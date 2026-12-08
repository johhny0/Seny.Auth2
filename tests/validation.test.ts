import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { errorHandler } from "../src/api/middlewares/errorHandler";
import { registerValidation, validate } from "../src/validations/authValidation";

const app = express();
app.use(express.json());
app.post("/check", registerValidation, validate, (_req, res) => res.status(201).json({ ok: true }));
app.use(errorHandler);

describe("auth validation contract", () => {
    it("rejects an invalid payload with the documented error envelope", async () => {
        const response = await request(app)
            .post("/check")
            .send({ email: "not-an-email", password: "short" });

        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe("VALIDATION_ERROR");
        expect(response.body.error.details).toBeInstanceOf(Array);
    });

    it("accepts a valid payload", async () => {
        const response = await request(app)
            .post("/check")
            .send({ email: "USER@example.com", password: "long-enough" });

        expect(response.status).toBe(201);
    });
});
