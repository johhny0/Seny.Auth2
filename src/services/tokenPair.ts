import { randomUUID } from "node:crypto";
import { RefreshTokenRepository, TokenIssuer } from "../domain/ports";
import { generateOpaqueToken, hashOpaqueToken } from "../infrastructure/security/opaqueToken";

export interface TokenPair {
    accessToken: string;
    refreshToken: string;
    refreshTokenId: string;
}

// Shared by login and refresh so both paths store tokens the same way.
export class TokenPairIssuer {

    constructor(
        private readonly tokens: TokenIssuer,
        private readonly refreshTokens: RefreshTokenRepository,
    ) { }

    async issue(userId: string, expiresAt: Date, familyId: string = randomUUID()): Promise<TokenPair> {
        const refreshToken = generateOpaqueToken();
        const record = await this.refreshTokens.save({
            familyId,
            userId,
            tokenHash: hashOpaqueToken(refreshToken),
            expiresAt,
        });

        return {
            accessToken: this.tokens.signAccessToken(userId),
            refreshToken,
            refreshTokenId: record.id,
        };
    }
}
