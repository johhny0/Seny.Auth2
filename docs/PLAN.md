# Seny.Auth — Implementation Plan

**Language:** all documentation, code comments, and API descriptions in English.
**Goal:** authentication microservice — email/password validation, JWT access tokens, refresh-token rotation, password reset, and (last) TOTP 2FA via Google Authenticator, backed by MySQL through Drizzle ORM.

## Scope and decisions

| Topic | Decision |
|---|---|
| Runtime / HTTP | Node.js, strict TypeScript, Express 5 (existing) |
| Validation | `express-validator` (already installed; reuse, do not add Zod) |
| Database | MySQL 8 + `drizzle-orm` + `mysql2` driver; `drizzle-kit` for migrations |
| Password hashing | `bcryptjs` (chosen over stdlib scrypt / argon2) |
| Access token | `jsonwebtoken`, short expiry (e.g. 15 min) from env |
| Refresh token | opaque random token, SHA-256 hash stored in DB, rotation with family revocation on reuse |
| Password reset | one-time opaque token, SHA-256 hash stored on user, short expiry; delivered through a `PasswordResetSender` port |
| 2FA (final phase) | `otplib` TOTP, `qrcode` setup payload, secret encrypted with AES-256-GCM |
| Architecture | Ports and adapters (SOLID): domain ports, application use cases, infrastructure adapters |
| Recovery codes | Deferred — not in this version |
| Tests | `vitest` + `supertest` |

Queue order: core auth → refresh token → password reset → 2FA. No 2FA schema, dependency, route, or test work happens before Phase 5.

## Current state

- `src/domain/`, `src/services/`, `src/validations/` exist but are empty.
- `src/index.ts` still has TODOs for JWT, ORM and tests.
- `EnvConfig.load()` uses `Boolean(process.env.X)`, so the string `"false"` becomes `true`.
- `JWT_SECRET` is present in `dev.env` but never loaded; no database URL or 2FA encryption key config.
- `dev.env` sets port 3001 while `docker-compose.yml` maps 3002; compose has no database service.
- Route responses are in Portuguese and must be translated to English.

## Target layout

Reuse existing folders; add only `infrastructure/`.

```
src/
  domain/            user entity + port interfaces (no framework imports)
    user.ts
    ports.ts         UserRepository, RefreshTokenRepository, PasswordHasher,
                     TokenIssuer, PasswordResetSender
                     SecretCipher, TotpProvider, narrow token and opaque-token ports
  services/          use cases grouped by domain (depend only on ports)
    access.ts         registration, login, refresh, logout, token pair issuance
    passwordReset.ts  request + confirm reset
    twoFactor.ts      setup, enable, login challenge exchange
  infrastructure/
    db/client.ts
    db/schema.ts
    repositories/userRepository.ts
    repositories/refreshTokenRepository.ts
    security/passwordHasher.ts      bcryptjs
    security/tokenIssuer.ts         jsonwebtoken (access + reset + MFA signing)
    security/opaqueToken.ts         NodeOpaqueTokens adapter (random + SHA-256)
    security/passwordResetSender.ts dev logging adapter  [ponytail: replace with email in prod]
    security/secretCipher.ts        Phase 5
    security/totpProvider.ts        Phase 5
  api/
    controllers/authController.ts, twoFactorController.ts, routeHandler.ts
    middlewares/authenticate.ts
    middlewares/errorHandler.ts
    routes.ts
    expressService.ts
  validations/authValidation.ts
  envConfig/index.ts
  swagger/           OpenAPI spec in English
  @types/express/index.d.ts
docs/
  architecture.md
  api.md
README.md
docker-compose.yml
```

## Dependencies to add

- **Phase 0:** runtime `drizzle-orm`, `mysql2`, `jsonwebtoken`, `bcryptjs`, `express-rate-limit`; dev `drizzle-kit`, `vitest`, `supertest`, `@types/jsonwebtoken`, `@types/supertest`.
- **Phase 5 only:** `otplib`, `qrcode`, `@types/qrcode`.
- Scripts: `db:generate`, `db:migrate`, `test`.

## Environment variables

`API_PORT` (3002), `API_HOST`, `APPLICATION_NAME`, `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL`, `RESET_TOKEN_TTL`, and (Phase 5) `TOTP_ENCRYPTION_KEY` (32-byte key in hex/base64). Existing `API_USE_*` flags parsed with `=== "true"`. Add `.env.example` with English comments; never commit real secrets.

## Database schema

- `users`: `id varchar(36) primary key` (UUID generated in code), `email varchar(255) not null unique` (normalized to lowercase), `passwordHash text not null`, `passwordResetTokenHash varchar(255)`, `passwordResetExpiresAt timestamp`, `createdAt timestamp`, `updatedAt timestamp`.
- `refresh_tokens`: `id varchar(36) primary key`, `familyId varchar(36) not null`, `userId varchar(36) not null references users(id) on delete cascade`, `tokenHash varchar(255) not null unique`, `expiresAt timestamp not null`, `revokedAt timestamp`, `replacedById varchar(36)`, `createdAt timestamp`. Enables rotation, reuse detection, and "log out all sessions".
- Phase 5 adds `twoFactorEnabled boolean not null default false` and `twoFactorSecret text` (encrypted) to `users`, with a new migration.

## HTTP API

| Method | Path | Body | Result |
|---|---|---|---|
| POST | `/auth/register` | `{ email, password }` | 201 `{ id, email }` |
| POST | `/auth/login` | `{ email, password }` | 200 `{ accessToken, refreshToken }` |
| POST | `/auth/refresh` | `{ refreshToken }` | 200 new token pair; old token revoked |
| POST | `/auth/logout` | `{ refreshToken }` | 204; revokes that token |
| POST | `/auth/password-reset/request` | `{ email }` | 202 always (no account enumeration) |
| POST | `/auth/password-reset/confirm` | `{ token, newPassword }` | 200; invalidates all refresh sessions |
| GET | `/auth/me` | authenticated | 200 current user |

**Phase 5 adds:** `POST /auth/2fa/setup`, `POST /auth/2fa/enable`, `POST /auth/2fa/login`, and changes `/auth/login` to return `{ requiresTwoFactor, mfaToken }` when 2FA is enabled.

Validation failures → 400, bad credentials → 401, errors never leak internals.

## Tasks — dependency order, parallel-safe within each phase

The ID is the **dependency order**, not a single file queue. Tasks in the same phase have no dependency on each other and can be checked off **at the same time by different agents**.

### Phase 0 — Foundation

- [x] **T0.1** Fix `EnvConfig`: parse booleans with `=== "true"`, add `databaseUrl`, `jwtSecret`, `jwtExpiresIn`, token TTLs, align port to 3002, set app name to Auth. *(depends: none; parallel: with T0.2)*
- [x] **T0.2** Add Phase 0 dependencies, `db:*` / `test` scripts, and `.env.example`. *(depends: none; parallel: with T0.1)*
- [x] **T0.3** Define the initial ports in `src/domain/ports.ts` and the `User` entity; establish English-only comment/doc convention. *(depends: none; parallel: with T0.1)*

### Phase 1 — Adapters (four parallel lanes)

- [x] **T1.1** Drizzle schema (`users`, `refresh_tokens`), client, initial migration, `UserRepository` and `RefreshTokenRepository`. *(depends: T0.3; parallel: T1.2, T1.3, T1.4)*
- [x] **T1.2** Security adapters: `PasswordHasher` (bcryptjs), `TokenIssuer` (JWT access + reset signing), `opaqueToken` (random + SHA-256), `PasswordResetSender` dev adapter. *(depends: T0.3; parallel: T1.1, T1.3, T1.4)*
- [x] **T1.3** HTTP contracts: DTOs, `express-validator` chains, error middleware, `Express.Request.user` typing. *(depends: T0.3; parallel: T1.1, T1.2, T1.4)*
- [x] **T1.4** Docs skeleton: `README.md`, `docs/architecture.md`, `docs/api.md`, English OpenAPI spec. *(depends: T0.1; parallel: T1.1–T1.3)*

### Phase 2 — Core use cases (three parallel lanes)

- [x] **T2.1** `registerUser`, `loginUser`: validate, hash/compare, issue access + refresh token pair. *(depends: T1.1, T1.2, T1.3; parallel: T2.2, T2.3)*
- [x] **T2.2** `refreshAccessToken`, `logout`: rotate token, detect reuse and revoke the family, revoke on logout. *(depends: T1.1, T1.2, T1.3; parallel: T2.1, T2.3)*
- [x] **T2.3** `requestPasswordReset`, `resetPassword`: hashed single-use token with expiry, new hash, revoke all refresh sessions. *(depends: T1.1, T1.2, T1.3; parallel: T2.1, T2.2)*

### Phase 3 — Wiring

- [x] **T3.1** `authController` + routes for register, login, refresh, logout, password-reset request/confirm, `me`; translate existing route messages to English. *(depends: T2.1, T2.2, T2.3, T1.3; parallel: T3.2)*
- [x] **T3.2** Compose: add database service with volume and healthcheck; wire env vars (now MySQL). *(depends: T1.1; parallel: T3.1)*
- [x] **T3.3** `index.ts` composition root: instantiate adapters, inject into use cases, mount router, error handler, rate limiters. *(depends: T3.1; parallel: none)*

### Phase 4 — Verification (three parallel lanes)

- [x] **T4.1** Unit tests: hasher, token issuer, opaque token, token pair, TTL parser and use cases (TOTP/cipher tests deferred to T5.5). *(depends: T2.1, T2.2, T2.3; parallel: T4.2, T4.3)*
- [x] **T4.2** Integration tests with supertest: register/login/refresh/logout/reset happy and sad paths. *(depends: T3.3; parallel: T4.1, T4.3)*
- [x] **T4.3** Finalize English docs and OpenAPI for the core API. *(depends: T3.1; parallel: T4.1, T4.2)*

### Phase 5 — 2FA (end of the queue)

- [x] **T5.1** Migration: add `twoFactorEnabled` and encrypted `twoFactorSecret` to `users`. *(depends: T4.2; parallel: T5.2)*
- [x] **T5.2** Install `otplib`, `qrcode`, `@types/qrcode`; add `SecretCipher` (AES-256-GCM) and `TotpProvider` ports/adapters; add `TOTP_ENCRYPTION_KEY` to config. *(depends: T4.2; parallel: T5.1)*
- [x] **T5.3** Use cases `setup2fa`, `enable2fa`, `loginWith2fa`; patch `loginUser` to return the MFA challenge when 2FA is enabled. *(depends: T5.1, T5.2; parallel: none)*
- [x] **T5.4** Routes/controllers: `/auth/2fa/setup`, `/auth/2fa/enable`, `/auth/2fa/login`; update login response contract. *(depends: T5.3; parallel: none)*
- [x] **T5.5** 2FA unit + integration tests; update English docs and OpenAPI. *(depends: T5.4; parallel: none)*

## Parallel lanes at a glance

- **Agent A (data):** T0.3 → T1.1 → T3.2 → T5.1
- **Agent B (security):** T0.3 → T1.2 → T2.2 → T3.1 → T5.2 → T5.3 → T5.4
- **Agent C (use cases / HTTP):** T0.3 → T1.3 → T2.1 + T2.3 → T3.1 → T5.4
- **Agent D (docs/config):** T0.1 + T0.2 → T1.4 → T4.3 → T5.5

T3.1 is the join point for Phases 1–2; T3.3 starts once it is done, then tests fan out again. Phase 5 starts only after core verification (T4.2) passes.

## Security non-negotiables

- bcryptjs with a salt; generic error for both "unknown email" and "wrong password".
- Refresh tokens opaque, stored only as hashes, rotated on use, family revoked on reuse.
- Password reset tokens single-use, hashed, short-lived; request endpoint always returns 202; reset revokes every refresh session.
- TOTP secrets encrypted at rest, never returned after setup, never logged (Phase 5).
- Rate limit login, refresh, password reset and 2FA endpoints; validate all input at the boundary.
- No secrets in logs or error responses.

## Deliberately deferred

2FA recovery codes, email verification, audit log. Recovery codes can be added with the 2FA phase when account recovery is required. `PasswordResetSender` currently logs the token in dev only — swap in an email adapter before production; that is a documented ceiling, not a forgotten task.

**Open item — revisit after all planned tasks are complete (after T5.5):** decide whether to implement 2FA recovery codes. This is an explicit follow-up requested by the project owner; do not close it silently.
