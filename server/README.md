# ASCEND 2 API

## Requirements
- Node.js 22+
- PostgreSQL 15+

## Setup
1. Copy `.env.example` to `.env` and set a unique random `JWT_SECRET`.
2. Create a PostgreSQL database named `ascend2`.
3. Apply the migration: `psql "$DATABASE_URL" -f server/migrations/001_initial.sql`.
4. Install dependencies with `npm install`.
5. Start API: `npm run dev:api`.

## Endpoints
- `GET /api/health` — API and database health.
- `POST /api/auth/register` — create account and initial progress.
- `POST /api/auth/login` — issue 15-minute access token.
- `GET /api/me` — current account and progress; requires Bearer token.

Passwords are hashed with bcrypt. SQL uses parameterized queries. Auth endpoints are rate limited. Tokens are short-lived. Refresh tokens, email verification, password reset, and account deletion are intentionally not implemented yet; they require a separate security-reviewed stage.
