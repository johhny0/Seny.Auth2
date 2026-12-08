import { HttpError } from "../api/httpError";
import { RefreshTokenRepository, UserRepository } from "../domain/ports";
import { hashOpaqueToken } from "../infrastructure/security/opaqueToken";
import { TokenPairIssuer } from "./tokenPair";

function invalidRefreshToken(): HttpError {
    return new HttpError(401, "INVALID_REFRESH_TOKEN", "Invalid refresh token");
}

export class RefreshAccessToken {

    constructor(
        private readonly refreshTokens: RefreshTokenRepository,
        private readonly users: UserRepository,
        private readonly tokenPairs: TokenPairIssuer,
        private readonly refreshTokenTtlMs: number,
    ) { }

    async execute(refreshToken: string): Promise<{ accessToken: string; refreshToken: string }> {
        const record = await this.refreshTokens.findByHash(hashOpaqueToken(refreshToken));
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
