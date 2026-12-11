import { HttpError, invalidMfaTokenError, invalidTotpCodeError, unauthorizedError } from "../api/httpError";
import { MfaTokenIssuer, SecretCipher, TotpProvider, UserRepository } from "../domain/ports";
import { User } from "../domain/user";
import { TokenPairIssuer } from "./access";

function verifyTotpCode(user: User, code: string, totp: TotpProvider, cipher: SecretCipher): void {
    let secret: string;
    try {
        secret = cipher.decrypt(user.twoFactorSecret!);
    } catch {
        throw invalidMfaTokenError();
    }
    if (!totp.verify(code, secret)) {
        throw invalidTotpCodeError();
    }
}

export class Setup2fa {

    constructor(
        private readonly users: UserRepository,
        private readonly totp: TotpProvider,
        private readonly cipher: SecretCipher,
    ) { }

    async execute(userId: string): Promise<{ otpauthUri: string; qrDataUrl: string }> {
        const user = await this.users.findById(userId);
        if (!user) {
            throw unauthorizedError();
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

        verifyTotpCode(user, code, this.totp, this.cipher);
        await this.users.update({ ...user, twoFactorEnabled: true });
    }
}

export class LoginWith2fa {

    constructor(
        private readonly users: UserRepository,
        private readonly totp: TotpProvider,
        private readonly cipher: SecretCipher,
        private readonly mfaTokens: MfaTokenIssuer,
        private readonly tokenPairs: TokenPairIssuer,
        private readonly refreshTokenTtlMs: number,
    ) { }

    async execute(mfaToken: string, code: string): Promise<{ accessToken: string; refreshToken: string }> {
        let userId: string;
        try {
            userId = this.mfaTokens.verifyMfaToken(mfaToken).userId;
        } catch {
            throw invalidMfaTokenError();
        }

        const user = await this.users.findById(userId);
        if (!user || !user.twoFactorEnabled || !user.twoFactorSecret) {
            throw invalidMfaTokenError();
        }

        verifyTotpCode(user, code, this.totp, this.cipher);

        const pair = await this.tokenPairs.issue(user.id, new Date(Date.now() + this.refreshTokenTtlMs));
        return { accessToken: pair.accessToken, refreshToken: pair.refreshToken };
    }
}
