import { describe, expect, it } from "vitest";
import { BcryptPasswordHasher } from "../src/infrastructure/security/passwordHasher";
import { JwtTokenIssuer } from "../src/infrastructure/security/tokenIssuer";
import { generateOpaqueToken, hashOpaqueToken } from "../src/infrastructure/security/opaqueToken";

describe("security adapters", () => {
    it("hashes and compares passwords", async () => {
        const hasher = new BcryptPasswordHasher(4);
        const hash = await hasher.hash("secret");

        expect(hash).not.toBe("secret");
        expect(await hasher.compare("secret", hash)).toBe(true);
        expect(await hasher.compare("wrong", hash)).toBe(false);
    });

    it("signs and verifies tokens with separate audiences", () => {
        const issuer = new JwtTokenIssuer("test-secret", "15m", "15m");
        const access = issuer.signAccessToken("user-1");

        expect(issuer.verifyAccessToken(access)).toEqual({ userId: "user-1" });
        expect(() => issuer.verifyPasswordResetToken(access)).toThrow();

        const reset = issuer.signPasswordResetToken("user-1");
        expect(issuer.verifyPasswordResetToken(reset)).toEqual({ userId: "user-1" });
    });

    it("hashes opaque tokens deterministically", () => {
        const token = generateOpaqueToken();

        expect(hashOpaqueToken(token)).toMatch(/^[a-f0-9]{64}$/);
        expect(hashOpaqueToken(token)).toBe(hashOpaqueToken(token));
        expect(hashOpaqueToken(token)).not.toBe(hashOpaqueToken(generateOpaqueToken()));
    });
});
