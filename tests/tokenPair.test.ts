import { describe, expect, it } from "vitest";
import { ttlToMs } from "../src/envConfig/ttl";
import { AccessTokenIssuer, NewRefreshToken, RefreshToken, RefreshTokenRepository } from "../src/domain/ports";
import { hashOpaqueToken, NodeOpaqueTokens } from "../src/infrastructure/security/opaqueToken";
import { TokenPairIssuer } from "../src/services/access";

class FakeRefreshTokens implements RefreshTokenRepository {
    readonly records: NewRefreshToken[] = [];

    async save(token: NewRefreshToken): Promise<RefreshToken> {
        this.records.push(token);
        return {
            id: `id-${this.records.length}`,
            ...token,
            revokedAt: null,
            replacedById: null,
            createdAt: new Date(),
        };
    }

    async findByHash(): Promise<RefreshToken | null> { return null; }
    async revoke(): Promise<void> { }
    async revokeFamily(): Promise<void> { }
    async revokeAllForUser(): Promise<void> { }
}

const tokens = {
    signAccessToken: () => "access",
    verifyAccessToken: () => ({ userId: "user-1" }),
    signPasswordResetToken: () => "reset",
    verifyPasswordResetToken: () => ({ userId: "user-1" }),
} as AccessTokenIssuer;

describe("token pair issuer", () => {
    it("stores only a hash and returns the new record id", async () => {
        const repo = new FakeRefreshTokens();
        const pair = await new TokenPairIssuer(tokens, repo, new NodeOpaqueTokens()).issue("user-1", new Date(Date.now() + 1000));

        expect(pair.accessToken).toBe("access");
        expect(pair.refreshTokenId).toBe("id-1");
        expect(repo.records[0].userId).toBe("user-1");
        expect(repo.records[0].tokenHash).toBe(hashOpaqueToken(pair.refreshToken));
    });

    it("reuses the provided family on rotation", async () => {
        const repo = new FakeRefreshTokens();
        const issuer = new TokenPairIssuer(tokens, repo, new NodeOpaqueTokens());
        await issuer.issue("user-1", new Date(), "family-1");
        await issuer.issue("user-1", new Date(), "family-1");

        expect(repo.records[0].familyId).toBe("family-1");
        expect(repo.records[1].familyId).toBe("family-1");
    });
});

describe("TTL parser", () => {
    it("parses supported units", () => {
        expect(ttlToMs("500ms")).toBe(500);
        expect(ttlToMs("15m")).toBe(900_000);
        expect(ttlToMs("7d")).toBe(604_800_000);
    });

    it("rejects unknown formats", () => {
        expect(() => ttlToMs("tomorrow")).toThrow("Unsupported TTL format");
    });
});
