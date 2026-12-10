import { describe, expect, it } from "vitest";
import { NewRefreshToken, RefreshToken, RefreshTokenRepository, TotpProvider, UserRepository } from "../src/domain/ports";
import { NewUser, User } from "../src/domain/user";
import { BcryptPasswordHasher } from "../src/infrastructure/security/passwordHasher";
import { AesGcmSecretCipher } from "../src/infrastructure/security/secretCipher";
import { JwtTokenIssuer } from "../src/infrastructure/security/tokenIssuer";
import { Enable2fa } from "../src/services/enable2fa";
import { LoginUser } from "../src/services/loginUser";
import { LoginWith2fa } from "../src/services/loginWith2fa";
import { Setup2fa } from "../src/services/setup2fa";
import { TokenPairIssuer } from "../src/services/tokenPair";

const totp: TotpProvider = {
    generateSecret: () => "secret-123",
    buildUri: (email, secret) => `otpauth://totp/Seny%20Auth:${email}?secret=${secret}`,
    verify: (token, secret) => token === `code-${secret}`,
    buildQrDataUrl: async (uri) => `data:image/png;base64,${uri.length}`,
};

class Users implements UserRepository {
    constructor(readonly record: User) { }
    async findByEmail() { return this.record.email === "user@example.com" ? this.record : null; }
    async findById(id: string) { return id === this.record.id ? this.record : null; }
    async findByPasswordResetTokenHash() { return null; }
    async save(user: NewUser): Promise<User> { return { ...this.record, ...user }; }
    async update(user: User): Promise<User> { Object.assign(this.record, user); return user; }
}

class RefreshTokens implements RefreshTokenRepository {
    readonly records: NewRefreshToken[] = [];
    private seq = 0;
    async save(token: NewRefreshToken): Promise<RefreshToken> {
        this.records.push(token);
        return { id: `t-${++this.seq}`, ...token, revokedAt: null, replacedById: null, createdAt: new Date() };
    }
    async findByHash() { return null; }
    async revoke() { }
    async revokeFamily() { }
    async revokeAllForUser() { }
}

function makeUser(overrides: Partial<User> = {}): User {
    return {
        id: "user-1",
        email: "user@example.com",
        passwordHash: "hashed:secret",
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
        twoFactorEnabled: false,
        twoFactorSecret: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...overrides,
    };
}

function makeSut(user: User) {
    const users = new Users(user);
    const refreshTokens = new RefreshTokens();
    const cipher = new AesGcmSecretCipher("0".repeat(64));
    const tokens = new JwtTokenIssuer("test-secret", "15m", "15m");
    const pairs = new TokenPairIssuer(tokens, refreshTokens);
    const hasher = {
        hash: async (plain: string) => `hashed:${plain}`,
        compare: async (plain: string, hash: string) => hash === `hashed:${plain}`,
    };
    return {
        users, refreshTokens, tokens, pairs,
        setup: new Setup2fa(users, totp, cipher),
        enable: new Enable2fa(users, totp, cipher),
        login: new LoginUser(users, hasher, pairs, 60_000, tokens),
        login2fa: new LoginWith2fa(users, totp, cipher, tokens, pairs, 60_000),
        cipher,
    };
}

describe("2FA use cases", () => {
    it("stores an encrypted pending secret and returns setup data", async () => {
        const { users, setup, cipher } = makeSut(makeUser());
        const result = await setup.execute("user-1");

        expect(result.otpauthUri).toContain("otpauth://");
        expect(result.qrDataUrl).toContain("data:image/png;base64,");
        expect(users.record.twoFactorEnabled).toBe(false);
        expect(cipher.decrypt(users.record.twoFactorSecret!)).toBe("secret-123");
    });

    it("enables 2FA only with a valid code", async () => {
        const { users, setup, enable } = makeSut(makeUser());
        await setup.execute("user-1");

        await expect(enable.execute("user-1", "wrong")).rejects.toMatchObject({ code: "INVALID_TOTP_CODE" });
        await expect(enable.execute("user-1", "code-secret-123")).resolves.toBeUndefined();
        expect(users.record.twoFactorEnabled).toBe(true);
    });

    it("returns an MFA challenge instead of tokens when 2FA is enabled", async () => {
        const { login, refreshTokens } = makeSut(makeUser({ twoFactorEnabled: true }));
        const result = await login.execute({ email: "user@example.com", password: "secret" });

        expect(result).toEqual({ requiresTwoFactor: true, mfaToken: expect.any(String) });
        expect(refreshTokens.records).toHaveLength(0);
    });

    it("exchanges a valid challenge and code for a token pair", async () => {
        const { setup, enable, login, login2fa, tokens } = makeSut(makeUser());
        await setup.execute("user-1");
        await enable.execute("user-1", "code-secret-123");
        const challenge = await login.execute({ email: "user@example.com", password: "secret" });
        if (!("requiresTwoFactor" in challenge)) throw new Error("expected MFA challenge");

        const pair = await login2fa.execute(challenge.mfaToken, "code-secret-123");
        expect(pair.accessToken).toEqual(expect.any(String));
        expect(pair.refreshToken).toEqual(expect.any(String));
        expect(() => tokens.verifyAccessToken(pair.accessToken)).not.toThrow();

        await expect(login2fa.execute("garbage", "code-secret-123"))
            .rejects.toMatchObject({ code: "INVALID_MFA_TOKEN" });
        await expect(login2fa.execute(challenge.mfaToken, "wrong"))
            .rejects.toMatchObject({ code: "INVALID_TOTP_CODE" });
    });
});
