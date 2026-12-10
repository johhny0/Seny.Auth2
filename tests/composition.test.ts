import request from "supertest";
import { describe, expect, it } from "vitest";
import { EnvConfig } from "../src/envConfig";
import { createApp } from "../src/index";

describe("composition root", () => {
    it("wires validation and error handling before any database access", async () => {
        process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/db";
        process.env.JWT_SECRET = "test-secret";
        process.env.TOTP_ENCRYPTION_KEY = "0123456789abcdef".repeat(4);
        const config = new EnvConfig();
        config.load();

        const response = await request(createApp(config))
            .post("/auth/register")
            .send({ email: "invalid", password: "x" });

        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe("VALIDATION_ERROR");
    });
});
