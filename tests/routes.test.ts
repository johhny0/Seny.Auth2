import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { errorHandler } from "../src/api/middlewares/errorHandler";
import { AuthController } from "../src/api/controllers/authController";
import { TwoFactorController } from "../src/api/controllers/twoFactorController";
import { createAuthRouter } from "../src/api/routes/authRoutes";
import { UserRepository } from "../src/domain/ports";
import { User } from "../src/domain/user";
import { JwtTokenIssuer } from "../src/infrastructure/security/tokenIssuer";
import { LoginUser, Logout, RefreshAccessToken, RegisterUser } from "../src/services/access";
import { RequestPasswordReset, ResetPassword } from "../src/services/passwordReset";
import type { Enable2fa, LoginWith2fa, Setup2fa } from "../src/services/twoFactor";

const user: User = {
    id: "user-1",
    email: "user@example.com",
    passwordHash: "hash",
    passwordResetTokenHash: null,
    passwordResetExpiresAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
};

const users = {
    findByEmail: async () => null,
    findById: async (id: string) => (id === user.id ? user : null),
} as unknown as UserRepository;

const stub = <T>(execute?: (...args: never[]) => Promise<unknown>) =>
    ({ execute: execute ?? (async () => undefined) }) as unknown as T;

const controller = new AuthController(
    stub<RegisterUser>(async () => ({ id: user.id, email: user.email })),
    stub<LoginUser>(async () => ({ accessToken: "a", refreshToken: "r" })),
    stub<RefreshAccessToken>(),
    stub<Logout>(),
    stub<RequestPasswordReset>(),
    stub<ResetPassword>(),
);
const twoFactorController = new TwoFactorController(
    stub<Setup2fa>(),
    stub<Enable2fa>(),
    stub<LoginWith2fa>(),
);

const tokens = new JwtTokenIssuer("test-secret", "15m", "15m");
const app = express();
app.use(express.json());
app.use("/auth", createAuthRouter(controller, twoFactorController, tokens, users));
app.use(errorHandler);

describe("auth routes", () => {
    it("registers a user with a 201 response", async () => {
        const response = await request(app)
            .post("/auth/register")
            .send({ email: "user@example.com", password: "long-enough" });

        expect(response.status).toBe(201);
        expect(response.body).toEqual({ id: user.id, email: user.email });
    });

    it("returns 400 for an invalid payload", async () => {
        const response = await request(app)
            .post("/auth/register")
            .send({ email: "invalid", password: "short" });

        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe("VALIDATION_ERROR");
    });

    it("logs out with an empty 204 response", async () => {
        const response = await request(app)
            .post("/auth/logout")
            .send({ refreshToken: "token" });

        expect(response.status).toBe(204);
        expect(response.text).toBe("");
    });

    it("protects /auth/me with a bearer token", async () => {
        const denied = await request(app).get("/auth/me");
        expect(denied.status).toBe(401);
        expect(denied.body.error.code).toBe("UNAUTHORIZED");

        const granted = await request(app)
            .get("/auth/me")
            .set("Authorization", `Bearer ${tokens.signAccessToken(user.id)}`);
        expect(granted.status).toBe(200);
        expect(granted.body).toEqual({ id: user.id, email: user.email });
    });
});
