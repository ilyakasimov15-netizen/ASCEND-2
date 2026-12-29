# ASCEND 2 API

## Requirements
- Node.js 22+
- Docker Desktop (recommended for local PostgreSQL), or PostgreSQL 15+

## Local setup
1. Copy `.env.example` to `.env`.
2. Replace `JWT_SECRET` with a unique random value of at least 32 characters.
3. Start the development database: `docker compose up -d postgres`.
4. Install dependencies: `npm install`.
5. Start API: `npm run dev:api`.

The PostgreSQL container applies `server/migrations/001_initial.sql` automatically on its first start with an empty volume. If you need to re-run the initial migration in a disposable local environment, run `docker compose down -v` and start it again. This deletes the local database volume.

## Endpoints
- `GET /api/health` — API and database health.
- `POST /api/auth/register` — create account and initial progress.
- `POST /api/auth/login` — issue 15-minute access token.
- `GET /api/me` — current account and progress; requires Bearer token.

Passwords are hashed with bcrypt. SQL uses parameterized queries. Auth endpoints are rate limited. Tokens are short-lived. Refresh tokens, email verification, password reset, and account deletion are intentionally not implemented yet; they require a separate security-reviewed stage.

## Tests
Run `npm test`. API route tests use a fake in-memory pool; they do not require a live PostgreSQL server. The CI workflow runs tests and the frontend production build.
