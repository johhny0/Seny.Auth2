# API reference

All paths are relative to the local server `http://localhost:3002`. Request and response bodies are JSON. The contracts below follow [PLAN.md](PLAN.md); they describe the target API, so route availability depends on the implementation phases (T2.x use cases and T3.1 wiring). The machine-readable version lives in `src/swagger/swagger.json` and is browsable at `/docs`.

## Authentication

Protected routes require `Authorization: Bearer <accessToken>`. Refresh and logout take the opaque refresh token in the JSON body, not in a header.

## Generic error shape

Errors never expose internals. Every non-2xx response uses the same envelope:

```json
{
  "error": {
    "code": "INVALID_CREDENTIALS",
    "message": "Invalid email or password."
  }
}
```

`code` is a stable machine-readable string; `message` is a human-readable sentence without stack traces or database details. Validation errors (400) may add `details` array entries with `field` and `message`. Unknown emails and wrong passwords both return the same `INVALID_CREDENTIALS` 401.

Common codes: `VALIDATION_ERROR` (400), `EMAIL_ALREADY_EXISTS` (409), `INVALID_CREDENTIALS` (401), `INVALID_TOKEN` (401), `UNAUTHORIZED` (401), `INTERNAL_ERROR` (500). The exact code values are finalized with the error middleware in T1.3 and T4.3.

## POST /auth/register

Create an account with an email and password. Emails are normalized to lowercase.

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
| 400 | `VALIDATION_ERROR` | Missing/malformed email or password that fails policy |
| 409 | `EMAIL_ALREADY_EXISTS` | Email is already registered |
| 500 | `INTERNAL_ERROR` | Unexpected failure |

## POST /auth/login

Exchange credentials for a token pair.

**Request body**

```json
{ "email": "user@example.com", "password": "correct horse battery staple" }
```

**Success — 200**

```json
{ "accessToken": "<jwt>", "refreshToken": "<opaque token>" }
```

**Errors**

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Missing/malformed fields |
| 401 | `INVALID_CREDENTIALS` | Unknown email or wrong password (same response for both) |
| 500 | `INTERNAL_ERROR` | Unexpected failure |

In Phase 5, an account with 2FA enabled returns a challenge instead of the token pair: `200 { "requiresTwoFactor": true, "mfaToken": "<short-lived token>" }`, followed by `POST /auth/2fa/login`.

## POST /auth/refresh

Rotate a refresh token. The presented token is revoked and a new pair is returned. Reuse of an already-rotated token revokes the entire token family.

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
| 400 | `VALIDATION_ERROR` | Missing refresh token |
| 401 | `INVALID_TOKEN` | Unknown, expired, revoked or reused token |
| 500 | `INTERNAL_ERROR` | Unexpected failure |

## POST /auth/logout

Revoke the presented refresh token. An unknown or already-revoked token is a no-op.

**Request body**

```json
{ "refreshToken": "<opaque token>" }
```

**Success — 204**, no body.

**Errors**

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Missing refresh token |
| 500 | `INTERNAL_ERROR` | Unexpected failure |

## POST /auth/password-reset/request

Ask for a password reset token. The endpoint always returns the same 202 response for any syntactically valid email, so callers cannot enumerate accounts. A known account receives a short-lived, single-use token through `PasswordResetSender` (development logs it; production needs an email adapter).

**Request body**

```json
{ "email": "user@example.com" }
```

**Success — 202** (identical for known and unknown accounts)

```json
{ "message": "If the account exists, a password reset link has been sent." }
```

**Errors**

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Missing or malformed email |
| 500 | `INTERNAL_ERROR` | Unexpected failure |

## POST /auth/password-reset/confirm

Set a new password using the one-time token. A successful reset invalidates all refresh sessions for the user.

**Request body**

```json
{ "token": "<one-time token>", "newPassword": "a new strong password" }
```

**Success — 200**

```json
{ "message": "Password reset successfully." }
```

**Errors**

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Missing/malformed token or weak new password |
| 401 | `INVALID_TOKEN` | Invalid, expired or already-used token (generic message) |
| 500 | `INTERNAL_ERROR` | Unexpected failure |

## GET /auth/me

Return the authenticated user. Requires `Authorization: Bearer <accessToken>`. No request body.

**Success — 200**

```json
{
  "id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
  "email": "user@example.com",
  "createdAt": "2026-01-01T00:00:00.000Z",
  "updatedAt": "2026-01-01T00:00:00.000Z"
}
```

Password hashes, reset token hashes and other secrets are never returned.

**Errors**

| Status | Code | When |
|---|---|---|
| 401 | `UNAUTHORIZED` | Missing, malformed or expired access token |
| 500 | `INTERNAL_ERROR` | Unexpected failure |

## Planned for Phase 5 (2FA)

These endpoints are **not implemented yet** and are documented only as the planned contract:

| Method | Path | Body | Result |
|---|---|---|---|
| POST | `/auth/2fa/setup` | authenticated | TOTP secret and QR payload, shown once |
| POST | `/auth/2fa/enable` | `{ code }` | Enables 2FA after a valid TOTP code |
| POST | `/auth/2fa/login` | `{ mfaToken, code }` | Token pair when the MFA challenge succeeds |

TOTP secrets are encrypted at rest. Recovery codes are deferred and are not part of this version.
