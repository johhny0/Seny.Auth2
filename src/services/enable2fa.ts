import { HttpError } from "../api/httpError";
import { SecretCipher, TotpProvider, UserRepository } from "../domain/ports";

export class Enable2fa {

    constructor(
        private readonly users: UserRepository,
        private readonly totp: TotpProvider,
        private readonly cipher: SecretCipher,
    ) { }

    async execute(userId: string, code: string): Promise<void> {
        const user = await this.users.findById(userId);
        if (!user?.twoFactorSecret) {
            throw new HttpError(400, "TOTP_NOT_CONFIGURED", "2FA setup is not pending");
        }

        const secret = this.cipher.decrypt(user.twoFactorSecret);
        if (!this.totp.verify(code, secret)) {
            throw new HttpError(401, "INVALID_TOTP_CODE", "Invalid 2FA code");
        }

        await this.users.update({ ...user, twoFactorEnabled: true });
    }
}
