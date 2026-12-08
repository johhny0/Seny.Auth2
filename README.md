# Seny.Auth

Authentication microservice for the Seny platform. It provides email/password registration and login, short-lived JWT access tokens, rotating opaque refresh tokens, and password reset. TOTP two-factor authentication is planned for the final phase (Phase 5); recovery codes are deferred and not part of this version.

## Stack

- Node.js and strict TypeScript
- Express 5
- PostgreSQL with Drizzle ORM (`postgres` driver, `drizzle-kit` migrations)
- `bcryptjs` for password hashing
- `jsonwebtoken` for signed access tokens
- `express-validator` for boundary validation, `vitest` and `supertest` for tests

## Prerequisites

- Node.js with npm
- A reachable PostgreSQL instance (connection string set through `DATABASE_URL`)
- Docker Compose is optional; a PostgreSQL service is **planned for T3.2** and is not present yet — `docker-compose.yml` currently runs only the application container

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the example environment file and edit the values:

   ```bash
   cp .env.example .env
   ```

   Never commit real secrets. Only the literal value `true` enables an `API_USE_*` toggle.

3. Start PostgreSQL and point `DATABASE_URL` at it. A local PostgreSQL service started with Docker Compose is planned for T3.2; until then, supply your own database.

4. Apply migrations once the initial migration is generated (data layer work, T1.1):

   ```bash
   npm run db:migrate
   ```

5. Start the service:

   ```bash
   npm run dev
   ```

   The API listens on `API_PORT` (default `3002`); Swagger UI is served at `/docs` and the raw OpenAPI document at `/swagger`.

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `APPLICATION_NAME` | `Auth` | Name shown in startup logs |
| `API_HOST` | `http://localhost` | Public host used in log output |
| `API_PORT` | `3002` | HTTP listen port |
| `DATABASE_URL` | empty | PostgreSQL connection string used by Drizzle |
| `JWT_SECRET` | empty | Secret used to sign access tokens |
| `JWT_EXPIRES_IN` | `15m` | Access token signing expiry |
| `ACCESS_TOKEN_TTL` | `15m` | Access token lifetime |
| `REFRESH_TOKEN_TTL` | `7d` | Refresh token lifetime |
| `RESET_TOKEN_TTL` | `15m` | Password reset token lifetime |
| `TOTP_ENCRYPTION_KEY` | empty | 32-byte hex/base64 key for TOTP secrets; needed from Phase 5 (planned) |
| `API_USE_HELMET` | `true` | Enable Helmet security headers (`"true"` only) |
| `API_USE_MORGAN` | `true` | Enable Morgan request logging (`"true"` only) |
| `API_USE_CORS` | `true` | Enable CORS (`"true"` only) |
| `API_MORGAN_FORMAT` | `dev` | Morgan log format |

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Run the API with reload via `ts-node-dev` |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm test` | Run the test suite once (`vitest run`) |
| `npm run test:watch` | Run tests in watch mode |
| `npm run db:generate` | Generate a migration from Drizzle schema changes |
| `npm run db:migrate` | Apply pending migrations |

## Architecture

The service uses ports and adapters: the domain owns entities and port interfaces with no framework imports, use cases depend only on ports, infrastructure adapters implement those ports, and the API layer delivers HTTP. See [docs/architecture.md](docs/architecture.md) for the folder map and key decisions, and [docs/api.md](docs/api.md) for the endpoint reference.

## Roadmap notes

- TOTP 2FA (`/auth/2fa/setup`, `/auth/2fa/enable`, `/auth/2fa/login`) is planned for Phase 5.
- 2FA recovery codes are deferred; they can be added with the 2FA phase when account recovery is required.
