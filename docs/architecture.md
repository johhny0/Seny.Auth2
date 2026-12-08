# Architecture

Seny.Auth follows ports and adapters (hexagonal architecture). The goal is to keep authentication rules independent of Express, Drizzle and the token libraries, so use cases can be tested without a database or HTTP server.

## Dependency direction

```
api (delivery)  ->  services (use cases)  ->  domain (ports + entity)
                         ^                        ^
                         |                        |
                 infrastructure (adapters) -------+
```

- `domain/` holds the `User` entity and port interfaces (`UserRepository`, `RefreshTokenRepository`, `PasswordHasher`, `TokenIssuer`, `PasswordResetSender`). It has no framework, database or HTTP imports.
- `services/` holds use cases. Each depends only on domain ports, never on infrastructure or Express. Use cases receive dependencies through constructor injection from the composition root (`src/index.ts`).
- `infrastructure/` implements the ports: Drizzle repositories, bcrypt hashing, JWT signing, opaque token generation/hashing and the password reset sender.
- `api/` is the delivery layer: controllers, request validation, authentication middleware, error middleware, router and Express setup. It translates HTTP to use-case calls and back.
- `src/index.ts` is the composition root: it loads configuration, wires adapters into use cases and mounts the router.

Dependencies point inward. Inner layers never import outer layers.

## Folder map

Matches the target layout in [PLAN.md](PLAN.md):

```
src/
  domain/            user entity + port interfaces (no framework imports)
    user.ts
    ports.ts         UserRepository, RefreshTokenRepository, PasswordHasher,
                     TokenIssuer, PasswordResetSender
                     (+ SecretCipher, TotpProvider in Phase 5)
  services/          use cases (depend only on ports)
    registerUser.ts
    loginUser.ts
    refreshAccessToken.ts
    logout.ts
    requestPasswordReset.ts
    resetPassword.ts
    setup2fa.ts       Phase 5
    enable2fa.ts      Phase 5
    loginWith2fa.ts   Phase 5
  infrastructure/
    db/client.ts
    db/schema.ts
    repositories/userRepository.ts
    repositories/refreshTokenRepository.ts
    security/passwordHasher.ts      bcryptjs
    security/tokenIssuer.ts         jsonwebtoken (access + reset signing)
    security/opaqueToken.ts         random token + SHA-256 hashing
    security/passwordResetSender.ts dev logging adapter [ponytail: replace with email in prod]
    security/secretCipher.ts        Phase 5
    security/totpProvider.ts        Phase 5
  api/
    controllers/authController.ts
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
  PLAN.md
README.md
docker-compose.yml
```

## Key decisions

- **Password hashing:** `bcryptjs` with a salt. An unknown email and a wrong password produce the same generic 401 response.
- **Access tokens:** `jsonwebtoken`, short-lived (default `15m`), verified by the `authenticate` middleware for protected routes.
- **Refresh tokens:** opaque random tokens; only their SHA-256 hashes are stored. Each use rotates the token within a token family; reuse of an already-rotated token revokes the whole family. Logout revokes the presented token.
- **Password reset:** one-time opaque token, stored only as a hash with a short expiry and delivered through the `PasswordResetSender` port. The request endpoint always returns 202 to prevent account enumeration. A successful reset invalidates all refresh sessions.
- **Validation:** `express-validator` chains at the HTTP boundary; errors become 400 responses with generic messages.
- **2FA:** TOTP with `otplib`, a QR setup payload via `qrcode`, and secrets encrypted with AES-256-GCM, deferred to Phase 5. No 2FA schema, dependency, route or test work happens before that phase.
- **Recovery codes:** deferred; not implemented in this version.
- **Secrets:** never logged and never returned in error responses. In development, `PasswordResetSender` logs the reset token; an email adapter must replace it before production.

## Testing strategy

- `vitest` for unit tests of use cases and infrastructure adapters (hasher, token issuer, opaque tokens, rotation/reuse detection and reset flows), using in-memory fakes of the domain ports.
- `supertest` for integration tests of the Express app: register, login, refresh, logout and reset happy/sad paths, plus validation and error middleware behaviour.
- `npm test` runs the suite once; `npm run test:watch` runs it in watch mode.
