export class HttpError extends Error {

    constructor(
        readonly status: number,
        readonly code: string,
        message: string,
        readonly details?: unknown,
    ) {
        super(message);
        this.name = "HttpError";
    }
}

// Shared error construction so callers cannot drift on codes or messages.
export function unauthorizedError(): HttpError {
    return new HttpError(401, "UNAUTHORIZED", "Invalid or expired access token");
}

export function invalidMfaTokenError(): HttpError {
    return new HttpError(401, "INVALID_MFA_TOKEN", "Invalid or expired 2FA challenge");
}

export function invalidTotpCodeError(): HttpError {
    return new HttpError(401, "INVALID_TOTP_CODE", "Invalid 2FA code");
}
