import { PasswordResetConfirmRequest } from "../api/dtos/authDto";
import { HttpError } from "../api/httpError";
import { PasswordHasher, RefreshTokenRepository, TokenIssuer, UserRepository } from "../domain/ports";
import { hashOpaqueToken } from "../infrastructure/security/opaqueToken";

function invalidResetToken(): HttpError {
    return new HttpError(400, "INVALID_RESET_TOKEN", "Invalid or expired reset token");
}

export class ResetPassword {

    constructor(
        private readonly users: UserRepository,
        private readonly hasher: PasswordHasher,
        private readonly tokens: TokenIssuer,
        private readonly refreshTokens: RefreshTokenRepository,
    ) { }

    async execute(input: PasswordResetConfirmRequest): Promise<void> {
        let userId: string;
        try {
            userId = this.tokens.verifyPasswordResetToken(input.token).userId;
        } catch {
            throw invalidResetToken();
        }

        const tokenHash = hashOpaqueToken(input.token);
        const user = await this.users.findByPasswordResetTokenHash(tokenHash);
        if (!user || user.id !== userId || !user.passwordResetExpiresAt || user.passwordResetExpiresAt <= new Date()) {
            throw invalidResetToken();
        }

        const passwordHash = await this.hasher.hash(input.newPassword);
        await this.users.update({
            ...user,
            passwordHash,
            passwordResetTokenHash: null,
            passwordResetExpiresAt: null,
        });
        await this.refreshTokens.revokeAllForUser(user.id);
    }
}
