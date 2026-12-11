# Seny.Auth

Authentication microservice for the Seny platform. It provides email/password registration and login, short-lived JWT access tokens, rotating opaque refresh tokens with family revocation on reuse, password reset, TOTP two-factor authentication, and a protected current-user endpoint. 2FA recovery codes are deferred and are an explicit open item for review after all planned tasks.

## Stack

- Node.js and strict TypeScript
- Express 5
- MySQL 8 with Drizzle ORM (`mysql2` driver, `drizzle-kit` migrations)
- `bcryptjs` for password hashing, `jsonwebtoken` for signed access tokens
- `express-validator` for boundary validation, `express-rate-limit` for login/refresh/password-reset/2FA throttling
- `otplib` and `qrcode` for TOTP, AES-256-GCM (`node:crypto`) for secrets at rest
- `vitest` and `supertest` for tests (in-memory repositories; no live database needed for the suite)

## Prerequisites

- Node.js with npm
- A reachable MySQL 8 instance: `docker-compose.yml` provides a `mysql` service with a healthcheck, or supply your own database through `DATABASE_URL`
- Docker Compose is optional; it is the easiest way to start MySQL

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the example environment file and edit the values:

   ```bash
   cp .env.example .env
   ```

   `.env.example` documents every variable used by the service. Never commit real secrets. Only the literal value `true` enables an `API_USE_*` toggle.

3. Start MySQL. Either use Compose for just the database and run the API locally:

   ```bash
   docker compose up -d mysql
   ```

   Or start both the database and the app container (the app waits for the database healthcheck and is published on port `3002`):

   ```bash
   docker compose up --build
   ```

   When running the API locally, keep `DATABASE_URL` in `.env` pointed at `localhost:3306`; Compose injects its own `DATABASE_URL` using the `mysql` service hostname.

4. Apply migrations (generate first only when the Drizzle schema changes):

   ```bash
   npm run db:generate
   npm run db:migrate
   ```

5. Start the service locally if you did not use Compose for the app:

   ```bash
   npm run dev
   ```

   The API listens on `API_PORT` (default `3002`). `GET /` is a health route, Swagger UI is served at `/docs`, and the raw OpenAPI document at `/swagger`.

6. Run the tests:

   ```bash
   npm test
   ```

   Integration tests use in-memory repositories through `supertest`, so no live database is required for the test suite.

## API examples

With the service running, call the endpoints from a shell. Replace the bracketed values with tokens returned by earlier responses. For a 2FA-enabled account, `login` returns an MFA challenge instead of a token pair; complete it with `POST /auth/2fa/login`.

```bash
BASE=http://localhost:3002/auth
EMAIL=user@example.com
PASSWORD='correct horse battery staple'
ACCESS_TOKEN='<accessToken from login>'
REFRESH_TOKEN='<refreshToken from login>'
MFA_TOKEN='<mfaToken from login>'

# Register (201)
curl -X POST "$BASE/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}"

# Login (200): token pair, or { requiresTwoFactor: true, mfaToken } when 2FA is enabled
curl -X POST "$BASE/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}"

# Current user (200)
curl "$BASE/me" -H "Authorization: Bearer $ACCESS_TOKEN"

# Rotate a refresh token (200)
curl -X POST "$BASE/refresh" -H 'Content-Type: application/json' \
  -d "{\"refreshToken\":\"$REFRESH_TOKEN\"}"

# Revoke a refresh token (204, empty body)
curl -X POST "$BASE/logout" -H 'Content-Type: application/json' \
  -d "{\"refreshToken\":\"$REFRESH_TOKEN\"}"

# Request a password reset (202, empty body, identical for unknown emails)
curl -X POST "$BASE/password-reset/request" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\"}"

# Confirm the reset with the one-time token (200, empty body)
curl -X POST "$BASE/password-reset/confirm" -H 'Content-Type: application/json' \
  -d '{"token":"<one-time reset token>","newPassword":"a new strong password"}'

# 2FA setup (200): returns otpauthUri and qrDataUrl, shown once
curl -X POST "$BASE/2fa/setup" -H "Authorization: Bearer $ACCESS_TOKEN"

# 2FA enable (200, empty body): use a 6-digit code from the authenticator app
curl -X POST "$BASE/2fa/enable" -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H 'Content-Type: application/json' -d '{"code":"123456"}'

# Complete the login challenge (200): new token pair
curl -X POST "$BASE/2fa/login" -H 'Content-Type: application/json' \
  -d "{\"mfaToken\":\"$MFA_TOKEN\",\"code\":\"123456\"}"
```

See [docs/api.md](docs/api.md) for request bodies, error codes and rate limits.

## Environment variables

All variables below are listed in `.env.example`:

| Variable | Default | Description |
|---|---|---|
| `APPLICATION_NAME` | `Auth` | Name shown in startup logs |
| `API_HOST` | `http://localhost` | Public host used in log output |
| `API_PORT` | `3002` | HTTP listen port |
| `DATABASE_URL` | empty | MySQL connection string used by Drizzle |
| `JWT_SECRET` | empty | Secret used to sign access and password-reset tokens |
| `JWT_EXPIRES_IN` | `15m` | Access token signing expiry |
| `ACCESS_TOKEN_TTL` | `15m` | Access token lifetime |
| `REFRESH_TOKEN_TTL` | `7d` | Refresh token lifetime |
| `RESET_TOKEN_TTL` | `15m` | Password reset token lifetime |
| `TOTP_ENCRYPTION_KEY` | empty | 32-byte hex/base64 key for TOTP secrets; required to start the service |
| `API_USE_HELMET` | `true` | Enable Helmet security headers (`"true"` only) |
| `API_USE_MORGAN` | `true` | Enable Morgan request logging (`"true"` only) |
| `API_USE_CORS` | `true` | Enable CORS (`"true"` only) |
| `API_MORGAN_FORMAT` | `dev` | Morgan log format |

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Run the API with reload via `ts-node-dev` |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled service from `dist/` |
| `npm test` | Run the test suite once (`vitest run`) |
| `npm run test:watch` | Run tests in watch mode |
| `npm run db:generate` | Generate a migration from Drizzle schema changes |
| `npm run db:migrate` | Apply pending migrations |
| `npm run db:seed` | Run every `*.ts` in `src/scripts/seeds/` (optional arg: another folder); admin seed uses `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` |

## Architecture

The service uses ports and adapters: the domain owns entities and port interfaces with no framework imports, use cases depend only on ports, infrastructure adapters implement those ports, `src/index.ts` wires everything through `createApp(config)`, and the API layer delivers HTTP. See [docs/architecture.md](docs/architecture.md) for the folder map and key decisions, [docs/api.md](docs/api.md) for the endpoint reference, and [docs/PLAN.md](docs/PLAN.md) for task status.

## Roadmap notes

- TOTP 2FA (`/auth/2fa/setup`, `/auth/2fa/enable`, `/auth/2fa/login`) is implemented, together with a login challenge response (`requiresTwoFactor`, `mfaToken`).
- 2FA recovery codes are deferred; they remain an explicit open item for review after all planned tasks are complete (after T5.5).
- The development `PasswordResetSender` logs the reset token; an email adapter must replace it before production.
