import { randomUUID } from "node:crypto";
import { LoginRequest, RegisterRequest } from "../api/dtos/authDto";
import { HttpError } from "../api/httpError";
import {
    AccessTokenIssuer,
    MfaTokenIssuer,
    OpaqueTokenHasher,
    OpaqueTokens,
    PasswordHasher,
    RefreshTokenRepository,
    UserRepository,
} from "../domain/ports";
import { User } from "../domain/user";

export interface TokenPair {
    accessToken: string;
    refreshToken: string;
    refreshTokenId: string;
}

// Shared by login and refresh so both paths store tokens the same way.
export class TokenPairIssuer {

    constructor(
        private readonly tokens: AccessTokenIssuer,
        private readonly refreshTokens: RefreshTokenRepository,
        private readonly opaqueTokens: OpaqueTokens,
    ) { }

    async issue(userId: string, expiresAt: Date, familyId: string = randomUUID()): Promise<TokenPair> {
        const refreshToken = this.opaqueTokens.generate();
        const record = await this.refreshTokens.save({
            familyId,
            userId,
            tokenHash: this.opaqueTokens.hash(refreshToken),
            expiresAt,
        });

        return {
            accessToken: this.tokens.signAccessToken(userId),
            refreshToken,
            refreshTokenId: record.id,
        };
    }
}

function emailInUse(): HttpError {
    return new HttpError(409, "EMAIL_IN_USE", "Email is already registered");
}

function isUniqueViolation(error: unknown): boolean {
    return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

export class RegisterUser {

    constructor(
        private readonly users: UserRepository,
        private readonly hasher: PasswordHasher,
    ) { }

    async execute(input: RegisterRequest): Promise<{ id: string; email: string }> {
        if (await this.users.findByEmail(input.email)) {
            throw emailInUse();
        }

        const passwordHash = await this.hasher.hash(input.password);

        let saved: User;
        try {
            saved = await this.users.save({ email: input.email, passwordHash });
        } catch (error) {
            if (isUniqueViolation(error)) {
                throw emailInUse();
            }
            throw error;
        }

        return { id: saved.id, email: saved.email };
    }
}

export type LoginResult =
    | { accessToken: string; refreshToken: string }
    | { requiresTwoFactor: true; mfaToken: string };

export class LoginUser {

    constructor(
        private readonly users: UserRepository,
        private readonly hasher: PasswordHasher,
        private readonly tokenPairs: TokenPairIssuer,
        private readonly refreshTokenTtlMs: number,
        private readonly mfaTokens: MfaTokenIssuer,
    ) { }

    async execute(input: LoginRequest): Promise<LoginResult> {
        const user = await this.users.findByEmail(input.email);
        if (!user || !(await this.hasher.compare(input.password, user.passwordHash))) {
            throw new HttpError(401, "INVALID_CREDENTIALS", "Invalid email or password");
        }

        if (user.twoFactorEnabled) {
            return { requiresTwoFactor: true, mfaToken: this.mfaTokens.signMfaToken(user.id) };
        }

        const pair = await this.tokenPairs.issue(user.id, new Date(Date.now() + this.refreshTokenTtlMs));
        return { accessToken: pair.accessToken, refreshToken: pair.refreshToken };
    }
}

function invalidRefreshToken(): HttpError {
    return new HttpError(401, "INVALID_REFRESH_TOKEN", "Invalid refresh token");
}

export class RefreshAccessToken {

    constructor(
        private readonly refreshTokens: RefreshTokenRepository,
        private readonly users: UserRepository,
        private readonly tokenPairs: TokenPairIssuer,
        private readonly refreshTokenTtlMs: number,
        private readonly opaqueTokens: OpaqueTokenHasher,
    ) { }

    async execute(refreshToken: string): Promise<{ accessToken: string; refreshToken: string }> {
        const record = await this.refreshTokens.findByHash(this.opaqueTokens.hash(refreshToken));
        if (!record) {
            throw invalidRefreshToken();
        }

        // A revoked token presented again means it was already rotated: kill the whole session family.
        if (record.revokedAt !== null) {
            await this.refreshTokens.revokeFamily(record.familyId);
            throw invalidRefreshToken();
        }

        if (record.expiresAt.getTime() <= Date.now()) {
            throw invalidRefreshToken();
        }

        const user = await this.users.findById(record.userId);
        if (!user) {
            throw invalidRefreshToken();
        }

        // Issue before revoking so replacedById always points to an existing record.
        // ponytail: concurrent refresh of the same token can rotate twice; add an atomic
        // claim (update where revoked_at is null) before issuing if that race matters.
        const pair = await this.tokenPairs.issue(
            user.id,
            new Date(Date.now() + this.refreshTokenTtlMs),
            record.familyId,
        );
        await this.refreshTokens.revoke(record.id, pair.refreshTokenId);

        return { accessToken: pair.accessToken, refreshToken: pair.refreshToken };
    }
}

export class Logout {

    constructor(
        private readonly refreshTokens: RefreshTokenRepository,
        private readonly opaqueTokens: OpaqueTokenHasher,
    ) { }

    // Idempotent: unknown and already-revoked tokens produce the same silent success.
    async execute(refreshToken: string): Promise<void> {
        const record = await this.refreshTokens.findByHash(this.opaqueTokens.hash(refreshToken));
        if (record && record.revokedAt === null) {
            await this.refreshTokens.revoke(record.id);
        }
    }
}
