import { randomUUID } from "node:crypto";
import express, { type Express } from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { AuthController } from "../src/api/controllers/authController";
import { TwoFactorController } from "../src/api/controllers/twoFactorController";
import { errorHandler } from "../src/api/middlewares/errorHandler";
import { createAuthRouter } from "../src/api/routes/authRoutes";
import type {
    NewRefreshToken,
    PasswordResetSender,
    RefreshToken,
    RefreshTokenRepository,
    UserRepository,
} from "../src/domain/ports";
import type { NewUser, User } from "../src/domain/user";
import { ttlToMs } from "../src/envConfig/ttl";
import { BcryptPasswordHasher } from "../src/infrastructure/security/passwordHasher";
import { NodeOpaqueTokens } from "../src/infrastructure/security/opaqueToken";
import { JwtTokenIssuer } from "../src/infrastructure/security/tokenIssuer";
import { LoginUser, Logout, RefreshAccessToken, RegisterUser, TokenPairIssuer } from "../src/services/access";
import { RequestPasswordReset, ResetPassword } from "../src/services/passwordReset";
import type { Enable2fa, LoginWith2fa, Setup2fa } from "../src/services/twoFactor";

class InMemoryUsers implements UserRepository {
    readonly records = new Map<string, User>();

    async findByEmail(email: string): Promise<User | null> {
        return [...this.records.values()].find((user) => user.email === email) ?? null;
    }

    async findById(id: string): Promise<User | null> {
        return this.records.get(id) ?? null;
    }

    async findByPasswordResetTokenHash(hash: string): Promise<User | null> {
        return [...this.records.values()].find((user) => user.passwordResetTokenHash === hash) ?? null;
    }

    async save(newUser: NewUser): Promise<User> {
        const now = new Date();
        const user: User = {
            ...newUser,
            id: randomUUID(),
            passwordResetTokenHash: null,
            passwordResetExpiresAt: null,
            createdAt: now,
            updatedAt: now,
        };
        this.records.set(user.id, user);
        return user;
    }

    async update(user: User): Promise<User> {
        this.records.set(user.id, user);
        return user;
    }
}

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

function makeApp() {
    const users = new InMemoryUsers();
    const refreshTokens = new InMemoryRefreshTokens();
    const tokens = new JwtTokenIssuer("test-secret", "15m", "15m");
    const hasher = new BcryptPasswordHasher(4); // low cost keeps repeated runs fast
    const opaqueTokens = new NodeOpaqueTokens();
    const pairs = new TokenPairIssuer(tokens, refreshTokens, opaqueTokens);
    const sent: Array<{ email: string; token: string }> = [];
    const sender: PasswordResetSender = {
        send: async (email, token) => { sent.push({ email, token }); },
    };

    const controller = new AuthController(
        new RegisterUser(users, hasher),
        new LoginUser(users, hasher, pairs, ttlToMs("1h"), tokens),
        new RefreshAccessToken(refreshTokens, users, pairs, ttlToMs("1h"), opaqueTokens),
        new Logout(refreshTokens, opaqueTokens),
        new RequestPasswordReset(users, tokens, sender, ttlToMs("15m"), opaqueTokens),
        new ResetPassword(users, hasher, tokens, refreshTokens, opaqueTokens),
    );
    const stub = <T>() => ({ execute: async () => undefined }) as unknown as T;
    const twoFactorController = new TwoFactorController(
        stub<Setup2fa>(),
        stub<Enable2fa>(),
        stub<LoginWith2fa>(),
    );

    const app = express();
    app.use(express.json());
    app.use("/auth", createAuthRouter(controller, twoFactorController, tokens, users));
    app.use(errorHandler);
    return { app, refreshTokens, sent };
}

const uniqueEmail = () => `user-${randomUUID()}@example.com`;
const register = (app: Express, email: string, password: string) =>
    request(app).post("/auth/register").send({ email, password });
const login = (app: Express, email: string, password: string) =>
    request(app).post("/auth/login").send({ email, password });

describe("core auth API (integration)", () => {
    it("registers a user, rejects duplicates and invalid payloads", async () => {
        const { app } = makeApp();
        const email = uniqueEmail();
        const password = "password-123";

        const created = await register(app, email, password);
        expect(created.status).toBe(201);
        expect(created.body).toEqual({ id: expect.any(String), email });

        const duplicate = await register(app, email, password);
        expect(duplicate.status).toBe(409);
        expect(duplicate.body.error.code).toBe("EMAIL_IN_USE");

        const invalid = await register(app, "not-an-email", "short");
        expect(invalid.status).toBe(400);
        expect(invalid.body.error.code).toBe("VALIDATION_ERROR");
    });

    it("rejects bad credentials uniformly and logs in with a valid pair", async () => {
        const { app } = makeApp();
        const email = uniqueEmail();
        const password = "password-123";
        await register(app, email, password);

        for (const attempt of [{ email, password: "wrong-password" }, { email: uniqueEmail(), password }]) {
            const denied = await login(app, attempt.email, attempt.password);
            expect(denied.status).toBe(401);
            expect(denied.body.error.code).toBe("INVALID_CREDENTIALS");
        }

        const granted = await login(app, email, password);
        expect(granted.status).toBe(200);
        expect(granted.body.accessToken).toEqual(expect.any(String));
        expect(granted.body.refreshToken).toEqual(expect.any(String));
    });

    it("rotates a refresh token and revokes the family on reuse", async () => {
        const { app, refreshTokens } = makeApp();
        const email = uniqueEmail();
        await register(app, email, "password-123");
        const original = await login(app, email, "password-123");

        const rotated = await request(app)
            .post("/auth/refresh")
            .send({ refreshToken: original.body.refreshToken });
        expect(rotated.status).toBe(200);
        expect(rotated.body.accessToken).toEqual(expect.any(String));
        expect(rotated.body.refreshToken).toEqual(expect.any(String));
        expect(rotated.body.refreshToken).not.toBe(original.body.refreshToken);

        const reused = await request(app)
            .post("/auth/refresh")
            .send({ refreshToken: original.body.refreshToken });
        expect(reused.status).toBe(401);
        expect(reused.body.error.code).toBe("INVALID_REFRESH_TOKEN");

        const successor = await request(app)
            .post("/auth/refresh")
            .send({ refreshToken: rotated.body.refreshToken });
        expect(successor.status).toBe(401);
        expect(successor.body.error.code).toBe("INVALID_REFRESH_TOKEN");
        expect(refreshTokens.records).toHaveLength(2);
        expect(refreshTokens.records.every((record) => record.revokedAt !== null)).toBe(true);
    });

    it("logs out without a body and invalidates that refresh token", async () => {
        const { app } = makeApp();
        const email = uniqueEmail();
        await register(app, email, "password-123");
        const loggedIn = await login(app, email, "password-123");

        const loggedOut = await request(app)
            .post("/auth/logout")
            .send({ refreshToken: loggedIn.body.refreshToken });
        expect(loggedOut.status).toBe(204);
        expect(loggedOut.text).toBe("");

        const refreshed = await request(app)
            .post("/auth/refresh")
            .send({ refreshToken: loggedIn.body.refreshToken });
        expect(refreshed.status).toBe(401);
        expect(refreshed.body.error.code).toBe("INVALID_REFRESH_TOKEN");
    });

    it("resets a password once, revokes sessions and hides unknown emails", async () => {
        const { app, sent } = makeApp();
        const email = uniqueEmail();
        const oldPassword = "password-123";
        const newPassword = "new-password-123";
        await register(app, email, oldPassword);
        const loggedIn = await login(app, email, oldPassword);

        const requested = await request(app)
            .post("/auth/password-reset/request")
            .send({ email });
        expect(requested.status).toBe(202);
        expect(sent).toHaveLength(1);
        expect(sent[0].email).toBe(email);
        expect(sent[0].token).toEqual(expect.any(String));

        const unknown = await request(app)
            .post("/auth/password-reset/request")
            .send({ email: uniqueEmail() });
        expect(unknown.status).toBe(202);
        expect(sent).toHaveLength(1);

        const confirmed = await request(app)
            .post("/auth/password-reset/confirm")
            .send({ token: sent[0].token, newPassword });
        expect(confirmed.status).toBe(200);

        const oldLogin = await login(app, email, oldPassword);
        expect(oldLogin.status).toBe(401);
        expect(oldLogin.body.error.code).toBe("INVALID_CREDENTIALS");

        const newLogin = await login(app, email, newPassword);
        expect(newLogin.status).toBe(200);

        const oldSession = await request(app)
            .post("/auth/refresh")
            .send({ refreshToken: loggedIn.body.refreshToken });
        expect(oldSession.status).toBe(401);
        expect(oldSession.body.error.code).toBe("INVALID_REFRESH_TOKEN");

        const replay = await request(app)
            .post("/auth/password-reset/confirm")
            .send({ token: sent[0].token, newPassword: "third-password-123" });
        expect(replay.status).toBe(400);
        expect(replay.body.error.code).toBe("INVALID_RESET_TOKEN");
    });

    it("protects /auth/me with the issued access token", async () => {
        const { app } = makeApp();
        const email = uniqueEmail();
        const created = await register(app, email, "password-123");
        const loggedIn = await login(app, email, "password-123");

        const denied = await request(app).get("/auth/me");
        expect(denied.status).toBe(401);
        expect(denied.body.error.code).toBe("UNAUTHORIZED");

        const granted = await request(app)
            .get("/auth/me")
            .set("Authorization", `Bearer ${loggedIn.body.accessToken}`);
        expect(granted.status).toBe(200);
        expect(granted.body).toEqual({ id: created.body.id, email });
    });
});
