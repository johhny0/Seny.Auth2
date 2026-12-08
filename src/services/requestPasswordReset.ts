import { PasswordResetSender, TokenIssuer, UserRepository } from "../domain/ports";
import { hashOpaqueToken } from "../infrastructure/security/opaqueToken";

export class RequestPasswordReset {

    constructor(
        private readonly users: UserRepository,
        private readonly tokens: TokenIssuer,
        private readonly sender: PasswordResetSender,
        private readonly resetTokenTtlMs: number,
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
                passwordResetTokenHash: hashOpaqueToken(token),
                passwordResetExpiresAt: new Date(Date.now() + this.resetTokenTtlMs),
            });
            await this.sender.send(user.email, token);
        } catch (error) {
            console.error("Password reset request failed", error);
            return;
        }
    }
}
