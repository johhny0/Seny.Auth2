import { PasswordResetSender } from "../../domain/ports";

// ponytail: dev-only adapter, prints the token instead of delivering email.
// Upgrade path: implement PasswordResetSender with an email provider before production.
export class ConsolePasswordResetSender implements PasswordResetSender {

    async send(email: string, token: string): Promise<void> {
        console.info(`[password-reset] token for ${email}: ${token}`);
    }
}
