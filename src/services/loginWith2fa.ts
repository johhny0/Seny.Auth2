import { HttpError } from "../api/httpError";
import { SecretCipher, TokenIssuer, TotpProvider, UserRepository } from "../domain/ports";
import { TokenPairIssuer } from "./tokenPair";

function invalidChallenge(): HttpError {
    return new HttpError(401, "INVALID_MFA_TOKEN", "Invalid or expired 2FA challenge");
}

export class LoginWith2fa {

    constructor(
        private readonly users: UserRepository,
        private readonly totp: TotpProvider,
        private readonly cipher: SecretCipher,
        private readonly tokens: TokenIssuer,
        private readonly tokenPairs: TokenPairIssuer,
        private readonly refreshTokenTtlMs: number,
    ) { }

    async execute(mfaToken: string, code: string): Promise<{ accessToken: string; refreshToken: string }> {
        let userId: string;
        try {
            userId = this.tokens.verifyMfaToken(mfaToken).userId;
        } catch {
            throw invalidChallenge();
        }

        const user = await this.users.findById(userId);
        if (!user || !user.twoFactorEnabled || !user.twoFactorSecret) {
            throw invalidChallenge();
        }

        let secret: string;
        try {
            secret = this.cipher.decrypt(user.twoFactorSecret);
        } catch {
            throw invalidChallenge();
        }

        if (!this.totp.verify(code, secret)) {
            throw new HttpError(401, "INVALID_TOTP_CODE", "Invalid 2FA code");
        }

        const pair = await this.tokenPairs.issue(user.id, new Date(Date.now() + this.refreshTokenTtlMs));
        return { accessToken: pair.accessToken, refreshToken: pair.refreshToken };
    }
}
