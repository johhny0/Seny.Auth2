import { PasswordResetConfirmRequest } from "../api/dtos/authDto";
import { HttpError } from "../api/httpError";
import {
    OpaqueTokenHasher,
    PasswordHasher,
    PasswordResetSender,
    PasswordResetTokenIssuer,
    RefreshTokenRepository,
    UserRepository,
} from "../domain/ports";

function invalidResetToken(): HttpError {
    return new HttpError(400, "INVALID_RESET_TOKEN", "Invalid or expired reset token");
}

export class RequestPasswordReset {

    constructor(
        private readonly users: UserRepository,
        private readonly tokens: PasswordResetTokenIssuer,
        private readonly sender: PasswordResetSender,
        private readonly resetTokenTtlMs: number,
        private readonly opaqueTokens: OpaqueTokenHasher,
    ) { }

    async execute(email: string): Promise<void> {
        // Always resolve so the endpoint can never reveal whether the account exists.
        // ponytail: failures stay silent to the caller and are only logged; queue email delivery when observability matters.
        try {
            const user = await this.users.findByEmail(email);
            if (!user) {
                return;
            }

            const token = this.tokens.signPasswordResetToken(user.id);
            await this.users.update({
                ...user,
                passwordResetTokenHash: this.opaqueTokens.hash(token),
                passwordResetExpiresAt: new Date(Date.now() + this.resetTokenTtlMs),
            });
            await this.sender.send(user.email, token);
        } catch (error) {
            console.error("Password reset request failed", error);
            return;
        }
    }
}

export class ResetPassword {

    constructor(
        private readonly users: UserRepository,
        private readonly hasher: PasswordHasher,
        private readonly tokens: PasswordResetTokenIssuer,
        private readonly refreshTokens: RefreshTokenRepository,
        private readonly opaqueTokens: OpaqueTokenHasher,
    ) { }

    async execute(input: PasswordResetConfirmRequest): Promise<void> {
        let userId: string;
        try {
            userId = this.tokens.verifyPasswordResetToken(input.token).userId;
        } catch {
            throw invalidResetToken();
        }

        const tokenHash = this.opaqueTokens.hash(input.token);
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
