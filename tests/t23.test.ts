import { describe, expect, it } from "vitest";
import type { PasswordHasher, PasswordResetSender, PasswordResetTokenIssuer, RefreshTokenRepository, UserRepository } from "../src/domain/ports";
import type { NewUser, User } from "../src/domain/user";
import { hashOpaqueToken, NodeOpaqueTokens } from "../src/infrastructure/security/opaqueToken";
import { RequestPasswordReset, ResetPassword } from "../src/services/passwordReset";

function makeUser(overrides: Partial<User> = {}): User {
    return {
        id: "u-1",
        email: "user@example.com",
        passwordHash: "old-hash",
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...overrides,
    };
}

class FakeUsers implements UserRepository {
    constructor(readonly records: User[] = []) { }
    async findByEmail(email: string) { return this.records.find(u => u.email === email) ?? null; }
    async findById(id: string) { return this.records.find(u => u.id === id) ?? null; }
    async findByPasswordResetTokenHash(hash: string) { return this.records.find(u => u.passwordResetTokenHash === hash) ?? null; }
    async save(newUser: NewUser) {
        const user = makeUser({ ...newUser, id: `u-${this.records.length + 1}` });
        this.records.push(user);
        return user;
    }
    async update(user: User) {
        this.records[this.records.findIndex(u => u.id === user.id)] = { ...user };
        return user;
    }
}

class FakeTokens implements PasswordResetTokenIssuer {
    fail = false;
    signAccessToken(userId: string) { return `access-${userId}`; }
    verifyAccessToken(token: string) { return { userId: token.slice(7) }; }
    signPasswordResetToken(userId: string) { return `reset-${userId}`; }
    verifyPasswordResetToken(token: string) {
        if (this.fail || !token.startsWith("reset-")) throw new Error("invalid token");
        return { userId: token.slice(6) };
    }
}

const hasher: PasswordHasher = {
    hash: async plain => `hashed:${plain}`,
    compare: async (plain, hash) => hash === `hashed:${plain}`,
};

function setup(existing = true) {
    const users = new FakeUsers(existing ? [makeUser()] : []);
    const tokens = new FakeTokens();
    const sent: Array<{ email: string; token: string }> = [];
    const sender: PasswordResetSender = { send: async (email, token) => { sent.push({ email, token }); } };
    const revoked: string[] = [];
    const refreshTokens = {
        revokeAllForUser: async (userId: string) => { revoked.push(userId); },
    } as unknown as RefreshTokenRepository;
    return { users, tokens, sender, sent, refreshTokens, revoked, opaqueTokens: new NodeOpaqueTokens() };
}

describe("password reset use cases", () => {
    it("stores a hashed reset token and sends it to an existing user", async () => {
        const { users, tokens, sender, sent, opaqueTokens } = setup();

        await new RequestPasswordReset(users, tokens, sender, 60_000, opaqueTokens).execute("user@example.com");

        expect(sent).toEqual([{ email: "user@example.com", token: "reset-u-1" }]);
        expect(users.records[0].passwordResetTokenHash).toBe(hashOpaqueToken("reset-u-1"));
        expect(users.records[0].passwordResetExpiresAt!.getTime()).toBeGreaterThan(Date.now());
    });

    it("stays silent for an unknown user", async () => {
        const { users, tokens, sender, sent, opaqueTokens } = setup(false);

        await expect(new RequestPasswordReset(users, tokens, sender, 60_000, opaqueTokens).execute("nobody@example.com"))
            .resolves.toBeUndefined();
        expect(sent).toHaveLength(0);
        expect(users.records).toHaveLength(0);
    });

    it("replaces the password hash, clears reset fields and revokes all sessions", async () => {
        const { users, tokens, refreshTokens, revoked, opaqueTokens } = setup();
        users.records[0] = makeUser({
            passwordResetTokenHash: hashOpaqueToken("reset-u-1"),
            passwordResetExpiresAt: new Date(Date.now() + 60_000),
        });

        await new ResetPassword(users, hasher, tokens, refreshTokens, opaqueTokens).execute({
            token: "reset-u-1",
            newPassword: "new-secret",
        });

        expect(users.records[0].passwordHash).toBe("hashed:new-secret");
        expect(users.records[0].passwordResetTokenHash).toBeNull();
        expect(users.records[0].passwordResetExpiresAt).toBeNull();
        expect(revoked).toEqual(["u-1"]);
    });

    it("rejects invalid, failed-verification, expired and mismatched tokens with the same error", async () => {
        const { users, tokens, refreshTokens, opaqueTokens } = setup();
        const useCase = new ResetPassword(users, hasher, tokens, refreshTokens, opaqueTokens);
        const expectInvalid = async (token: string) => {
            await expect(useCase.execute({ token, newPassword: "new-secret" })).rejects.toMatchObject({
                name: "HttpError",
                status: 400,
                code: "INVALID_RESET_TOKEN",
                message: "Invalid or expired reset token",
            });
        };

        await expectInvalid("garbage");

        tokens.fail = true;
        await expectInvalid("reset-u-1");
        tokens.fail = false;

        users.records[0] = makeUser({
            passwordResetTokenHash: hashOpaqueToken("reset-u-1"),
            passwordResetExpiresAt: new Date(Date.now() - 1),
        });
        await expectInvalid("reset-u-1");

        users.records[0] = makeUser({
            id: "u-2",
            passwordResetTokenHash: hashOpaqueToken("reset-u-1"),
            passwordResetExpiresAt: new Date(Date.now() + 60_000),
        });
        await expectInvalid("reset-u-1");
    });
});
