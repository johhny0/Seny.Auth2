# API reference

Base URL: `http://localhost:3002` (`API_PORT`). Request and response bodies are JSON unless a response is explicitly described as empty. This document describes the **implemented** API, including TOTP 2FA; `docs/PLAN.md` tracks task status. The machine-readable contract is `src/swagger/swagger.json`, browsable at `/docs` (raw JSON at `/swagger`).

## Authentication

`GET /auth/me` requires the header `Authorization: Bearer <accessToken>`. A missing, malformed or expired access token returns `401 UNAUTHORIZED`. Refresh and logout take the opaque refresh token in the JSON body, not in a header. Refresh tokens are never accepted as bearer tokens.

## Rate limiting

`POST /auth/login`, `POST /auth/refresh`, `POST /auth/password-reset/request`, `POST /auth/password-reset/confirm` and all three `/auth/2fa/*` endpoints are limited to **100 requests per 15 minutes per client IP**. Exceeding the limit returns `429 RATE_LIMITED` with the standard error envelope. Registration, logout and `/auth/me` are not rate-limited.

## Validation rules

Applied by `express-validator` at the HTTP boundary, before any use case runs:

- `email`: trimmed, valid email format, normalized (lowercased) — register, login and password-reset request.
- `password` / `newPassword`: string of **8–72 characters** — register, login and password-reset confirm.
- `refreshToken` / `token` / `mfaToken`: non-empty trimmed strings — refresh, logout, password-reset confirm and 2FA login.
- `code`: string of exactly **6 digits** — 2FA enable and login.

Invalid input returns `400 VALIDATION_ERROR`; `details` holds the raw `express-validator` field entries (for example `{ type, value, msg, path, location }`). A syntactically malformed JSON body returns `400 INVALID_JSON` before validation runs.

## Error envelope

Errors never leak internals. Every handled error uses this shape:

```json
{
  "error": {
    "code": "INVALID_CREDENTIALS",
    "message": "Invalid email or password"
  }
}
```

`code` is a stable machine-readable string and `message` is a human-readable sentence with no stack trace or database detail. `details` is optional and is only present for validation failures.

| Status | Code | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Request body fails a validation rule |
| 400 | `INVALID_JSON` | Malformed JSON body |
| 400 | `INVALID_RESET_TOKEN` | Reset token invalid, expired or already used |
| 400 | `TOTP_NOT_CONFIGURED` | No pending 2FA secret for the authenticated user |
| 401 | `INVALID_CREDENTIALS` | Unknown email or wrong password (same response for both) |
| 401 | `INVALID_REFRESH_TOKEN` | Refresh token unknown, expired, revoked or reused |
| 401 | `INVALID_MFA_TOKEN` | 2FA challenge token invalid or expired |
| 401 | `INVALID_TOTP_CODE` | Invalid TOTP code |
| 401 | `UNAUTHORIZED` | Missing, malformed or expired access token |
| 409 | `EMAIL_IN_USE` | Email is already registered |
| 429 | `RATE_LIMITED` | Rate limit exceeded on a login/refresh/password-reset endpoint |
| 500 | `INTERNAL_ERROR` | Unexpected failure |

Unmatched paths fall through to the service's legacy `404` handler, which returns `{ "msg": "..." }` rather than this envelope.

## POST /auth/register

Create an account. The email is normalized to lowercase; the password is hashed with bcrypt.

**Request body**

```json
{ "email": "user@example.com", "password": "correct horse battery staple" }
```

**Success — 201**

```json
{ "id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d", "email": "user@example.com" }
```

**Errors**

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_JSON` | Invalid fields or malformed JSON |
| 409 | `EMAIL_IN_USE` | Email is already registered |
| 500 | `INTERNAL_ERROR` | Unexpected failure |

## POST /auth/login

Exchange credentials for a token pair, or issue a 2FA challenge when the account has 2FA enabled. Rate-limited.

**Request body**

```json
{ "email": "user@example.com", "password": "correct horse battery staple" }
```

**Success — 200 (without 2FA)**

```json
{ "accessToken": "<jwt>", "refreshToken": "<opaque token>" }
```

**Success — 200 (with 2FA enabled)**

```json
{ "requiresTwoFactor": true, "mfaToken": "<short-lived token>" }
```

No refresh token is issued for a challenge; complete it with `POST /auth/2fa/login`.

**Errors**

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_JSON` | Invalid fields or malformed JSON |
| 401 | `INVALID_CREDENTIALS` | Unknown email or wrong password (identical response) |
| 429 | `RATE_LIMITED` | More than 100 requests in 15 minutes |
| 500 | `INTERNAL_ERROR` | Unexpected failure |

## POST /auth/refresh

Rotate a refresh token: the presented token is revoked and a new pair in the same token family is returned. Reusing an already-rotated token returns `401` and revokes the **entire family**. Rate-limited.

**Request body**

```json
{ "refreshToken": "<opaque token>" }
```

**Success — 200**

```json
{ "accessToken": "<new jwt>", "refreshToken": "<new opaque token>" }
```

**Errors**

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_JSON` | Missing token or malformed JSON |
| 401 | `INVALID_REFRESH_TOKEN` | Unknown, expired, revoked or reused token (reuse also revokes the family) |
| 429 | `RATE_LIMITED` | More than 100 requests in 15 minutes |
| 500 | `INTERNAL_ERROR` | Unexpected failure |

## POST /auth/logout

Revoke the presented refresh token. Idempotent: an unknown or already-revoked token produces the same silent success. No rate limit.

**Request body**

```json
{ "refreshToken": "<opaque token>" }
```

**Success — 204**, empty body.

**Errors**

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_JSON` | Missing token or malformed JSON |
| 500 | `INTERNAL_ERROR` | Unexpected failure |

## POST /auth/password-reset/request

Ask for a password reset. For any syntactically valid email the response is the same empty `202`, so accounts cannot be enumerated. For a known account a short-lived, single-use token is stored as a hash and delivered through `PasswordResetSender` (development logs it; production needs an email adapter). Rate-limited.

**Request body**

```json
{ "email": "user@example.com" }
```

**Success — 202**, empty body (identical for known and unknown accounts).

**Errors**

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_JSON` | Invalid email or malformed JSON |
| 429 | `RATE_LIMITED` | More than 100 requests in 15 minutes |
| 500 | `INTERNAL_ERROR` | Unexpected failure |

## POST /auth/password-reset/confirm

Set a new password using the one-time token. The token is consumed and every refresh session for the user is revoked. Rate-limited.

**Request body**

```json
{ "token": "<one-time token>", "newPassword": "a new strong password" }
```

**Success — 200**, empty body.

**Errors**

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_JSON` | Invalid fields or malformed JSON |
| 400 | `INVALID_RESET_TOKEN` | Invalid, expired or already-used token (generic message) |
| 429 | `RATE_LIMITED` | More than 100 requests in 15 minutes |
| 500 | `INTERNAL_ERROR` | Unexpected failure |

## GET /auth/me

Return the authenticated user's id and email. Requires `Authorization: Bearer <accessToken>`; no request body.

**Success — 200**

```json
{
  "id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
  "email": "user@example.com"
}
```

No password hash, reset-token hash or other secret is returned.

**Errors**

| Status | Code | When |
|---|---|---|
| 401 | `UNAUTHORIZED` | Missing, malformed or expired access token, or unknown user |
| 500 | `INTERNAL_ERROR` | Unexpected failure |

## POST /auth/2fa/setup

Generate a pending TOTP secret for the authenticated user. Requires a bearer access token. The secret is encrypted at rest (AES-256-GCM with `TOTP_ENCRYPTION_KEY`) and returned only inside the `otpauthUri` and its QR image; 2FA stays disabled until `/auth/2fa/enable` succeeds. Calling setup again replaces the pending secret. Rate-limited.

**Success — 200**

```json
{
  "otpauthUri": "otpauth://totp/Seny%20Auth:user%40example.com?secret=<base32>&issuer=Seny%20Auth",
  "qrDataUrl": "data:image/png;base64,<png>"
}
```

**Errors**

| Status | Code | When |
|---|---|---|
| 401 | `UNAUTHORIZED` | Missing, malformed or expired access token, or unknown user |
| 429 | `RATE_LIMITED` | More than 100 requests in 15 minutes |
| 500 | `INTERNAL_ERROR` | Unexpected failure |

## POST /auth/2fa/enable

Confirm the pending secret with a valid 6-digit TOTP code and enable 2FA. Requires a bearer access token. Rate-limited.

**Request body**

```json
{ "code": "123456" }
```

**Success — 200**, empty body.

**Errors**

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_JSON` | Invalid code or malformed JSON |
| 400 | `TOTP_NOT_CONFIGURED` | No pending setup for the authenticated user |
| 401 | `UNAUTHORIZED` | Missing, malformed or expired access token |
| 401 | `INVALID_TOTP_CODE` | Wrong or expired code |
| 429 | `RATE_LIMITED` | More than 100 requests in 15 minutes |
| 500 | `INTERNAL_ERROR` | Unexpected failure |

## POST /auth/2fa/login

Complete the challenge returned by `POST /auth/login` for a 2FA-enabled account. Rate-limited.

**Request body**

```json
{ "mfaToken": "<short-lived challenge token>", "code": "123456" }
```

**Success — 200**

```json
{ "accessToken": "<jwt>", "refreshToken": "<opaque token>" }
```

**Errors**

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_JSON` | Invalid fields or malformed JSON |
| 401 | `INVALID_MFA_TOKEN` | Challenge token invalid, expired, or account no longer has 2FA enabled |
| 401 | `INVALID_TOTP_CODE` | Wrong or expired code |
| 429 | `RATE_LIMITED` | More than 100 requests in 15 minutes |
| 500 | `INTERNAL_ERROR` | Unexpected failure |

Recovery codes are deferred: they remain an explicit open item for review after all planned tasks are complete (after T5.5).
