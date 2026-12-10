import { randomUUID } from "node:crypto";
import jwt, { SignOptions } from "jsonwebtoken";
import { TokenIssuer } from "../../domain/ports";

const ISSUER = "seny.auth";
const ACCESS_AUDIENCE = "seny.access";
const RESET_AUDIENCE = "seny.password-reset";
const MFA_AUDIENCE = "seny.mfa";

export class JwtTokenIssuer implements TokenIssuer {

    constructor(
        private readonly secret: string,
        private readonly accessTokenTtl: string,
        private readonly resetTokenTtl: string,
        private readonly mfaTokenTtl: string = "5m",
    ) {
        if (!secret) throw new Error("JWT secret must not be empty");
    }

    signAccessToken(userId: string): string {
        return this.sign(userId, this.accessTokenTtl, ACCESS_AUDIENCE);
    }

    verifyAccessToken(token: string): { userId: string } {
        return this.verify(token, ACCESS_AUDIENCE);
    }

    signPasswordResetToken(userId: string): string {
        return this.sign(userId, this.resetTokenTtl, RESET_AUDIENCE);
    }

    verifyPasswordResetToken(token: string): { userId: string } {
        return this.verify(token, RESET_AUDIENCE);
    }

    signMfaToken(userId: string): string {
        return this.sign(userId, this.mfaTokenTtl, MFA_AUDIENCE);
    }

    verifyMfaToken(token: string): { userId: string } {
        return this.verify(token, MFA_AUDIENCE);
    }

    private sign(userId: string, ttl: string, audience: string): string {
        const options: SignOptions = {
            subject: userId,
            expiresIn: ttl as SignOptions["expiresIn"],
            issuer: ISSUER,
            audience,
            jwtid: randomUUID(),
        };
        return jwt.sign({}, this.secret, options);
    }

    private verify(token: string, audience: string): { userId: string } {
        const payload = jwt.verify(token, this.secret, { issuer: ISSUER, audience });
        if (typeof payload === "string" || typeof payload.sub !== "string") {
            throw new Error("Invalid token payload");
        }
        return { userId: payload.sub };
    }
}
