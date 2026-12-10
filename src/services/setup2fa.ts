import { HttpError } from "../api/httpError";
import { SecretCipher, TotpProvider, UserRepository } from "../domain/ports";

export class Setup2fa {

    constructor(
        private readonly users: UserRepository,
        private readonly totp: TotpProvider,
        private readonly cipher: SecretCipher,
    ) { }

    async execute(userId: string): Promise<{ otpauthUri: string; qrDataUrl: string }> {
        const user = await this.users.findById(userId);
        if (!user) {
            throw new HttpError(401, "UNAUTHORIZED", "Invalid or expired access token");
        }

        const secret = this.totp.generateSecret();
        await this.users.update({
            ...user,
            twoFactorSecret: this.cipher.encrypt(secret),
            twoFactorEnabled: false,
        });

        const otpauthUri = this.totp.buildUri(user.email, secret);
        return { otpauthUri, qrDataUrl: await this.totp.buildQrDataUrl(otpauthUri) };
    }
}
