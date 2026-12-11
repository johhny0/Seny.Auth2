import { describe, expect, it } from "vitest";
import { HttpError } from "../src/api/httpError";
import { PasswordHasher, UserRepository } from "../src/domain/ports";
import { NewUser, User } from "../src/domain/user";
import { LoginUser, RegisterUser, TokenPairIssuer } from "../src/services/access";

class FakeUsers implements UserRepository {
    readonly saved = new Map<string, User>();
    saveError: unknown = null;

    async findByEmail(email: string): Promise<User | null> {
        return [...this.saved.values()].find((user) => user.email === email) ?? null;
    }

    async findById(id: string): Promise<User | null> {
        return this.saved.get(id) ?? null;
    }

    async findByPasswordResetTokenHash(hash: string): Promise<User | null> {
        return [...this.saved.values()].find((user) => user.passwordResetTokenHash === hash) ?? null;
    }

    async save(newUser: NewUser): Promise<User> {
        if (this.saveError !== null) {
            throw this.saveError;
        }
        const now = new Date();
        const user: User = {
            ...newUser,
            id: `user-${this.saved.size + 1}`,
            passwordResetTokenHash: null,
            passwordResetExpiresAt: null,
            createdAt: now,
            updatedAt: now,
        };
        this.saved.set(user.id, user);
        return user;
    }

    async update(user: User): Promise<User> {
        this.saved.set(user.id, user);
        return user;
    }
}

const hasher: PasswordHasher = {
    hash: async (plain) => `hash:${plain}`,
    compare: async (plain, hash) => hash === `hash:${plain}`,
};

const mfaTokens = {
    signMfaToken: () => "mfa-token",
    verifyMfaToken: () => ({ userId: "user-1" }),
};

function errorShape(promise: Promise<unknown>): Promise<unknown> {
    return promise.then(
        () => ({ resolved: true }),
        (error: HttpError) => ({ status: error.status, code: error.code, message: error.message }),
    );
}

function makePairs(onIssue?: (userId: string, expiresAt: Date) => void): TokenPairIssuer {
    return {
        issue: async (userId: string, expiresAt: Date) => {
            onIssue?.(userId, expiresAt);
            return {
                accessToken: "access-token",
                refreshToken: "refresh-token",
                refreshTokenId: "refresh-id",
            };
        },
    } as unknown as TokenPairIssuer;
}

describe("registerUser", () => {
    it("hashes the password and returns only id and email", async () => {
        const users = new FakeUsers();
        const result = await new RegisterUser(users, hasher).execute({ email: "a@example.com", password: "secret" });

        expect(result).toEqual({ id: "user-1", email: "a@example.com" });
        expect(users.saved.get("user-1")?.passwordHash).toBe("hash:secret");
    });

    it("rejects an email that is already registered", async () => {
        const users = new FakeUsers();
        await users.save({ email: "a@example.com", passwordHash: "hash:secret" });

        await expect(errorShape(new RegisterUser(users, hasher).execute({ email: "a@example.com", password: "secret" })))
            .resolves.toEqual({ status: 409, code: "EMAIL_IN_USE", message: "Email is already registered" });
    });

    it("treats a Postgres unique violation as an email conflict", async () => {
        const users = new FakeUsers();
        users.saveError = { code: "23505" };

        await expect(errorShape(new RegisterUser(users, hasher).execute({ email: "a@example.com", password: "secret" })))
            .resolves.toMatchObject({ status: 409, code: "EMAIL_IN_USE" });
    });
});

describe("loginUser", () => {
    it("returns a token pair with the configured refresh TTL", async () => {
        const users = new FakeUsers();
        await users.save({ email: "a@example.com", passwordHash: "hash:secret" });
        let issued: { userId: string; expiresAt: Date } | undefined;
        const login = new LoginUser(users, hasher, makePairs((userId, expiresAt) => {
            issued = { userId, expiresAt };
        }), 60_000, mfaTokens);

        const before = Date.now();
        const result = await login.execute({ email: "a@example.com", password: "secret" });
        const after = Date.now();

        expect(result).toEqual({ accessToken: "access-token", refreshToken: "refresh-token" });
        expect(issued?.userId).toBe("user-1");
        expect(issued!.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 60_000);
        expect(issued!.expiresAt.getTime()).toBeLessThanOrEqual(after + 60_000);
    });

    it("rejects a wrong password and an unknown email with the same 401", async () => {
        const users = new FakeUsers();
        await users.save({ email: "a@example.com", passwordHash: "hash:secret" });
        const login = new LoginUser(users, hasher, makePairs(), 60_000, mfaTokens);
        const expected = { status: 401, code: "INVALID_CREDENTIALS", message: "Invalid email or password" };

        await expect(errorShape(login.execute({ email: "a@example.com", password: "wrong" }))).resolves.toEqual(expected);
        await expect(errorShape(login.execute({ email: "missing@example.com", password: "secret" }))).resolves.toEqual(expected);
    });
});
