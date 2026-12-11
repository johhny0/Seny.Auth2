# Architecture

Seny.Auth follows ports and adapters (hexagonal architecture). Authentication rules stay independent of Express, Drizzle and the token libraries, so use cases can be tested with in-memory fakes instead of a database or HTTP server.

## Dependency direction

```
api (delivery)  ->  services (use cases)  ->  domain (ports + entity)
                          ^                        ^
                          |                        |
                  infrastructure (adapters) -------+
```

- `src/domain/` holds the `User` entity and narrow port interfaces. Token ports are split by use (`AccessTokenIssuer`, `PasswordResetTokenIssuer`, `MfaTokenIssuer`); `TokenIssuer` is their composition for adapters. Opaque tokens use `OpaqueTokenHasher` / `OpaqueTokenGenerator` so use cases never import infrastructure. No framework, database or HTTP imports.
- `src/services/` holds use cases grouped by domain in three modules: `access.ts` (registration, login, refresh, logout, shared token pair issuance), `passwordReset.ts` and `twoFactor.ts`. Each depends only on domain ports; dependencies arrive through constructor injection.
- `src/infrastructure/` implements the ports: Drizzle/MySQL repositories, bcrypt hashing, JWT signing, `NodeOpaqueTokens`, AES-GCM cipher, TOTP provider and the password reset sender. MySQL has no `RETURNING`, so repositories assign UUIDs in application code and read rows back after writes.
- `src/api/` is the delivery layer: separate `authController.ts` and `twoFactorController.ts` sharing `routeHandler.ts`, request validation, authentication, error and rate-limit middlewares, router, DTOs, `HttpError` and Express setup. It translates HTTP to use-case calls and back.
- `src/index.ts` is the composition root. `createApp(config: EnvConfig): Express` loads the database client, instantiates adapters, injects them into the use cases and controller, mounts the `/auth` router, sets up Swagger, the root routes and the error handler. `main()` loads `EnvConfig` from the environment and starts the listener.

Dependencies point inward; inner layers never import outer layers.

## Actual folder map

```
src/
  index.ts               composition root: createApp(config) + main()
  routes.ts              root health route and 404 fallback
  domain/
    user.ts
    ports.ts
  services/
    access.ts            register, login, refresh, logout, token pair issuance
    passwordReset.ts     request + confirm reset
    twoFactor.ts         setup, enable, login challenge exchange
  infrastructure/
    db/client.ts
    db/schema.ts
    repositories/userRepository.ts
    repositories/refreshTokenRepository.ts
    security/passwordHasher.ts       bcryptjs
    security/tokenIssuer.ts          jsonwebtoken (access + reset + MFA signing)
    security/opaqueToken.ts          NodeOpaqueTokens adapter (random + SHA-256)
    security/passwordResetSender.ts  dev logging adapter [ponytail: replace with email in prod]
    security/secretCipher.ts         AES-256-GCM for TOTP secrets
    security/totpProvider.ts         otplib + qrcode
  api/
    controllers/authController.ts
    controllers/twoFactorController.ts
    controllers/routeHandler.ts      shared route/error wiring
    middlewares/authenticate.ts
    middlewares/errorHandler.ts
    middlewares/rateLimit.ts
    routes/authRoutes.ts
    dtos/authDto.ts
    httpError.ts
    expressService.ts
    morganEnum.ts
  validations/authValidation.ts
  envConfig/index.ts, ttl.ts
  swagger/index.ts, swagger.json
  @types/express/index.d.ts
tests/                    vitest unit + supertest integration tests
docs/
  architecture.md
  api.md
  PLAN.md                task status tracker (not the live API contract)
README.md
docker-compose.yml        app + MySQL service with healthcheck
.env.example
```

`docs/PLAN.md` tracks which tasks are done and which are deferred. The current HTTP contract is [docs/api.md](api.md) and `src/swagger/swagger.json`.

## Key decisions

- **Password hashing:** `bcryptjs` with a salt. An unknown email and a wrong password produce the same generic `401 INVALID_CREDENTIALS`.
- **Access tokens:** `jsonwebtoken`, short-lived (default `15m`), verified by the `authenticate` middleware for `GET /auth/me`. Failures return `401 UNAUTHORIZED`.
- **Refresh tokens:** opaque random tokens stored only as SHA-256 hashes. Each use rotates the token within its family; reuse of a rotated token revokes the whole family with `401 INVALID_REFRESH_TOKEN`. Logout revokes only the presented token and is idempotent.
- **Password reset:** one-time signed token stored as a hash with a short expiry, delivered through `PasswordResetSender`. Request always returns `202`; confirm returns `400 INVALID_RESET_TOKEN` on bad input and revokes every refresh session on success.
- **Boundaries:** core auth and 2FA have separate controllers; both use the shared `routeHandler`. Use cases depend on narrow token ports and never import adapters. Shared HTTP errors and TOTP verification live in one place so codes and messages cannot drift.
- **Validation:** `express-validator` chains at the boundary; failures return `400 VALIDATION_ERROR` with field details. Malformed JSON returns `400 INVALID_JSON`. Emails are normalized; passwords must be 8–72 characters.
- **Rate limiting:** `express-rate-limit` allows 100 requests per 15 minutes per IP on login, refresh, both password-reset endpoints and all three 2FA endpoints; excess returns `429 RATE_LIMITED`.
- **2FA:** TOTP with `otplib`, QR setup payload via `qrcode`, and AES-256-GCM encrypted secrets. Setup stores an encrypted pending secret; enable verifies a code before flipping `twoFactorEnabled`; login returns a short-lived `mfaToken` challenge instead of a token pair, exchanged at `/auth/2fa/login`. Secrets are never returned after setup.
- **Recovery codes:** not implemented. This is an explicit open item to review after all planned tasks are complete (after T5.5), not a silently dropped feature.
- **Secrets:** never logged and never returned in error responses. In development `PasswordResetSender` logs the reset token; an email adapter must replace it before production.

## Testing strategy

- `vitest` unit tests cover use cases and infrastructure adapters, using in-memory fakes of the domain ports.
- `supertest` integration tests exercise the Express app from `createApp(config)` against in-memory repositories: register, login, refresh, logout, reset, validation and error handling. No live database is required for the suite.
- `npm test` runs the suite once; `npm run test:watch` runs it in watch mode.
