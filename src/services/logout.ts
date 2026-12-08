import { RefreshTokenRepository } from "../domain/ports";
import { hashOpaqueToken } from "../infrastructure/security/opaqueToken";

export class Logout {

    constructor(private readonly refreshTokens: RefreshTokenRepository) { }

    // Idempotent: unknown and already-revoked tokens produce the same silent success.
    async execute(refreshToken: string): Promise<void> {
        const record = await this.refreshTokens.findByHash(hashOpaqueToken(refreshToken));
        if (record && record.revokedAt === null) {
            await this.refreshTokens.revoke(record.id);
        }
    }
}
