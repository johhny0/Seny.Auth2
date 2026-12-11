import { describe, expect, it } from "vitest";
import { NewRefreshToken, RefreshToken, RefreshTokenRepository, UserRepository } from "../src/domain/ports";
import { User } from "../src/domain/user";
import { hashOpaqueToken, NodeOpaqueTokens } from "../src/infrastructure/security/opaqueToken";
import { JwtTokenIssuer } from "../src/infrastructure/security/tokenIssuer";
import { Logout, RefreshAccessToken, TokenPairIssuer } from "../src/services/access";

class InMemoryRefreshTokens implements RefreshTokenRepository {
    readonly records: RefreshToken[] = [];
    private seq = 0;

    async save(token: NewRefreshToken): Promise<RefreshToken> {
        const record: RefreshToken = {
            id: `token-${++this.seq}`,
            ...token,
            revokedAt: null,
            replacedById: null,
            createdAt: new Date(),
        };
        this.records.push(record);
        return record;
    }

    async findByHash(tokenHash: string): Promise<RefreshToken | null> {
        return this.records.find((record) => record.tokenHash === tokenHash) ?? null;
    }

    async revoke(id: string, replacedById?: string): Promise<void> {
        const record = this.records.find((item) => item.id === id);
        if (record) {
            record.revokedAt = new Date();
            record.replacedById = replacedById ?? null;
        }
    }

    async revokeFamily(familyId: string): Promise<void> {
        for (const record of this.records) {
            if (record.familyId === familyId && record.revokedAt === null) {
                record.revokedAt = new Date();
            }
        }
    }

    async revokeAllForUser(userId: string): Promise<void> {
        for (const record of this.records) {
            if (record.userId === userId && record.revokedAt === null) {
                record.revokedAt = new Date();
            }
        }
    }
}

const user: User = {
    id: "user-1",
    email: "user@example.com",
    passwordHash: "hash",
    passwordResetTokenHash: null,
    passwordResetExpiresAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
};

function setup() {
    const refreshTokens = new InMemoryRefreshTokens();
    const users = {
        findById: async (id: string) => (id === "user-1" ? user : null),
    } as unknown as UserRepository;
    const opaqueTokens = new NodeOpaqueTokens();
    const tokenPairs = new TokenPairIssuer(
        new JwtTokenIssuer("test-secret", "15m", "15m"),
        refreshTokens,
        opaqueTokens,
    );

    return {
        refreshTokens,
        refresh: new RefreshAccessToken(refreshTokens, users, tokenPairs, 60_000, opaqueTokens),
        logout: new Logout(refreshTokens, opaqueTokens),
    };
}

function seed(refreshTokens: InMemoryRefreshTokens, rawToken: string, expiresAt?: Date) {
    return refreshTokens.save({
        familyId: "family-1",
        userId: "user-1",
        tokenHash: hashOpaqueToken(rawToken),
        expiresAt: expiresAt ?? new Date(Date.now() + 60_000),
    });
}

describe("refresh token rotation and logout", () => {
    it("rotates a valid token into a new pair in the same family", async () => {
        const { refreshTokens, refresh } = setup();
        const oldRecord = await seed(refreshTokens, "old-token");
        const pair = await refresh.execute("old-token");

        expect(pair.accessToken).toEqual(expect.any(String));
        expect(pair.refreshToken).not.toBe("old-token");
        const newRecord = await refreshTokens.findByHash(hashOpaqueToken(pair.refreshToken));
        expect(newRecord?.familyId).toBe(oldRecord.familyId);
        expect(oldRecord.revokedAt).toBeInstanceOf(Date);
        expect(oldRecord.replacedById).toBe(newRecord?.id);
    });

    it("revokes the whole family when an old token is reused", async () => {
        const { refreshTokens, refresh } = setup();
        await seed(refreshTokens, "old-token");
        const pair = await refresh.execute("old-token");

        await expect(refresh.execute("old-token")).rejects.toMatchObject({
            status: 401,
            code: "INVALID_REFRESH_TOKEN",
        });
        const newRecord = await refreshTokens.findByHash(hashOpaqueToken(pair.refreshToken));
        expect(newRecord?.revokedAt).toBeInstanceOf(Date);
    });

    it("rejects an expired or unknown token with 401", async () => {
        const { refreshTokens, refresh } = setup();
        await seed(refreshTokens, "expired-token", new Date(Date.now() - 1000));

        await expect(refresh.execute("expired-token")).rejects.toMatchObject({ status: 401 });
        await expect(refresh.execute("unknown-token")).rejects.toMatchObject({ status: 401 });
        expect(refreshTokens.records).toHaveLength(1);
    });

    it("logs out idempotently without enumerating unknown tokens", async () => {
        const { refreshTokens, logout } = setup();
        const record = await seed(refreshTokens, "session-token");

        await logout.execute("session-token");
        const revokedAt = record.revokedAt;
        expect(revokedAt).toBeInstanceOf(Date);

        await logout.execute("session-token");
        await logout.execute("unknown-token");
        expect(record.revokedAt).toBe(revokedAt);
        expect(refreshTokens.records).toHaveLength(1);
    });
});
