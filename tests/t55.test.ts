import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { AuthController } from "../src/api/controllers/authController";
import { TwoFactorController } from "../src/api/controllers/twoFactorController";
import { errorHandler } from "../src/api/middlewares/errorHandler";
import { createAuthRouter } from "../src/api/routes/authRoutes";
import type {
    NewRefreshToken,
    RefreshTokenRepository,
    TotpProvider,
    UserRepository,
} from "../src/domain/ports";
import { NewUser, User } from "../src/domain/user";
import { ttlToMs } from "../src/envConfig/ttl";
import { BcryptPasswordHasher } from "../src/infrastructure/security/passwordHasher";
import { NodeOpaqueTokens } from "../src/infrastructure/security/opaqueToken";
import { AesGcmSecretCipher } from "../src/infrastructure/security/secretCipher";
import { JwtTokenIssuer } from "../src/infrastructure/security/tokenIssuer";
import { LoginUser, Logout, RefreshAccessToken, RegisterUser, TokenPairIssuer } from "../src/services/access";
import { RequestPasswordReset, ResetPassword } from "../src/services/passwordReset";
import { Enable2fa, LoginWith2fa, Setup2fa } from "../src/services/twoFactor";

const totp: TotpProvider = {
    generateSecret: () => "secret-123",
    buildUri: (email, secret) => `otpauth://totp/Seny%20Auth:${email}?secret=${secret}`,
    verify: (code, secret) => code === "123456" && secret === "secret-123",
    buildQrDataUrl: async (uri) => `data:image/png;base64,${Buffer.from(uri).toString("base64")}`,
};

class Users implements UserRepository {
    readonly records = new Map<string, User>();

    async findByEmail(email: string): Promise<User | null> {
        return [...this.records.values()].find((user) => user.email === email) ?? null;
    }
    async findById(id: string): Promise<User | null> {
        return this.records.get(id) ?? null;
    }
    async findByPasswordResetTokenHash(): Promise<User | null> {
        return null;
    }
    async save(newUser: NewUser): Promise<User> {
        const now = new Date();
        const user: User = {
            ...newUser,
            id: `user-${this.records.size + 1}`,
            passwordResetTokenHash: null,
            passwordResetExpiresAt: null,
            twoFactorEnabled: false,
            twoFactorSecret: null,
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

function makeApp() {
    const users = new Users();
    const issued: NewRefreshToken[] = [];
    const refreshTokens: RefreshTokenRepository = {
        save: async (token) => {
            issued.push(token);
            return { id: `token-${issued.length}`, ...token, revokedAt: null, replacedById: null, createdAt: new Date() };
        },
        findByHash: async () => null,
        revoke: async () => { },
        revokeFamily: async () => { },
        revokeAllForUser: async () => { },
    };
    const tokens = new JwtTokenIssuer("test-secret", "15m", "15m");
    const hasher = new BcryptPasswordHasher(4);
    const opaqueTokens = new NodeOpaqueTokens();
    const pairs = new TokenPairIssuer(tokens, refreshTokens, opaqueTokens);
    const cipher = new AesGcmSecretCipher("0".repeat(64));
    const stub = <T>() => ({ execute: async () => undefined }) as unknown as T;

    const controller = new AuthController(
        new RegisterUser(users, hasher),
        new LoginUser(users, hasher, pairs, ttlToMs("1h"), tokens),
        stub<RefreshAccessToken>(),
        stub<Logout>(),
        stub<RequestPasswordReset>(),
        stub<ResetPassword>(),
    );
    const twoFactorController = new TwoFactorController(
        new Setup2fa(users, totp, cipher),
        new Enable2fa(users, totp, cipher),
        new LoginWith2fa(users, totp, cipher, tokens, pairs, ttlToMs("1h")),
    );

    const app = express();
    app.use(express.json());
    app.use("/auth", createAuthRouter(controller, twoFactorController, tokens, users));
    app.use(errorHandler);
    return { app, users, tokens, cipher, issued };
}

async function register(app: express.Express): Promise<string> {
    const email = `user-${Date.now()}-${Math.random()}@example.com`;
    const response = await request(app).post("/auth/register").send({ email, password: "password-123" });
    expect(response.status).toBe(201);
    return email;
}

describe("2FA HTTP API", () => {
    it("requires a bearer token, stores the secret encrypted and validates the code", async () => {
        const { app, users, cipher } = makeApp();
        const email = await register(app);

        const denied = await request(app).post("/auth/2fa/setup");
        expect(denied.status).toBe(401);
        expect(denied.body.error.code).toBe("UNAUTHORIZED");

        const loggedIn = await request(app).post("/auth/login").send({ email, password: "password-123" });
        const bearer = `Bearer ${loggedIn.body.accessToken}`;
        const setup = await request(app).post("/auth/2fa/setup").set("Authorization", bearer);
        expect(setup.status).toBe(200);
        expect(setup.body.otpauthUri).toContain("otpauth://");
        expect(setup.body.qrDataUrl).toMatch(/^data:image\/png;base64,/);

        const user = await users.findByEmail(email);
        expect(user?.twoFactorEnabled).toBe(false);
        expect(cipher.decrypt(user!.twoFactorSecret!)).toBe("secret-123");

        const malformed = await request(app)
            .post("/auth/2fa/enable")
            .set("Authorization", bearer)
            .send({ code: "abc" });
        expect(malformed.status).toBe(400);
        expect(malformed.body.error.code).toBe("VALIDATION_ERROR");

        const wrong = await request(app)
            .post("/auth/2fa/enable")
            .set("Authorization", bearer)
            .send({ code: "000000" });
        expect(wrong.status).toBe(401);
        expect(wrong.body.error.code).toBe("INVALID_TOTP_CODE");
        expect((await users.findByEmail(email))?.twoFactorEnabled).toBe(false);
    });

    it("challenges 2FA logins and exchanges the challenge for a token pair", async () => {
        const { app, users, tokens, issued } = makeApp();
        const email = await register(app);
        const loggedIn = await request(app).post("/auth/login").send({ email, password: "password-123" });
        const bearer = `Bearer ${loggedIn.body.accessToken}`;

        await request(app).post("/auth/2fa/setup").set("Authorization", bearer);
        const enabled = await request(app)
            .post("/auth/2fa/enable")
            .set("Authorization", bearer)
            .send({ code: "123456" });
        expect(enabled.status).toBe(200);
        expect(enabled.text).toBe("");
        expect((await users.findByEmail(email))?.twoFactorEnabled).toBe(true);

        const challenge = await request(app).post("/auth/login").send({ email, password: "password-123" });
        expect(challenge.status).toBe(200);
        expect(challenge.body).toEqual({ requiresTwoFactor: true, mfaToken: expect.any(String) });
        expect(challenge.body.accessToken).toBeUndefined();
        expect(issued).toHaveLength(1);

        const badToken = await request(app)
            .post("/auth/2fa/login")
            .send({ mfaToken: "garbage", code: "123456" });
        expect(badToken.status).toBe(401);
        expect(badToken.body.error.code).toBe("INVALID_MFA_TOKEN");

        const badCode = await request(app)
            .post("/auth/2fa/login")
            .send({ mfaToken: challenge.body.mfaToken, code: "000000" });
        expect(badCode.status).toBe(401);
        expect(badCode.body.error.code).toBe("INVALID_TOTP_CODE");

        const exchanged = await request(app)
            .post("/auth/2fa/login")
            .send({ mfaToken: challenge.body.mfaToken, code: "123456" });
        expect(exchanged.status).toBe(200);
        expect(exchanged.body.accessToken).toEqual(expect.any(String));
        expect(exchanged.body.refreshToken).toEqual(expect.any(String));
        expect(() => tokens.verifyAccessToken(exchanged.body.accessToken)).not.toThrow();
        expect(issued).toHaveLength(2);

        const me = await request(app)
            .get("/auth/me")
            .set("Authorization", `Bearer ${exchanged.body.accessToken}`);
        expect(me.status).toBe(200);
        expect(me.body.email).toBe(email);
    });
});
