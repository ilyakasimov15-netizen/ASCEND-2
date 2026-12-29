# ASCEND 2 API

## Requirements
- Node.js 22+
- Docker Desktop (recommended for local PostgreSQL), or PostgreSQL 15+

## Local setup
1. Copy `.env.example` to `.env`.
2. Replace `JWT_SECRET` with a unique random value of at least 32 characters.
3. Start the development database: `docker compose up -d postgres`.
4. Install dependencies: `npm install`.
5. Start API: `npm run dev:api`; run frontend separately with `npm run dev`.

The PostgreSQL container applies migrations 001–004 automatically on its first start with an empty volume. For an existing database, apply each migration that has not yet been run, in order. In particular, apply migrations 003 and 004 before starting this version of the API:
`psql "$DATABASE_URL" -f server/migrations/003_gamification.sql`
`psql "$DATABASE_URL" -f server/migrations/004_hearts_regeneration.sql`.

## Endpoints
- `GET /api/health` — API and database health.
- `POST /api/auth/register` — create account and initial progress.
- `POST /api/auth/login` — issue 15-minute access token.
- `GET /api/me` — current account and server progress; requires Bearer token.
- `POST /api/me/answers/incorrect` — decrement hearts after an incorrect answer.
- `POST /api/me/lessons/:lessonId/complete` — validate submitted answers and award server-calculated XP.

The initial server lesson catalog contains `focus` (25 XP; two answer checks) and `body` (30 XP; one answer check). Duplicate lesson completion does not award XP twice. Daily streak changes are calculated using the database date.

Passwords are hashed with bcrypt. SQL uses parameterized queries. Auth endpoints are rate limited. Access tokens last 15 minutes and are held in browser sessionStorage for this prototype. A production release should move to Secure/HttpOnly/SameSite cookies with refresh-token rotation and CSRF protection, plus email verification, password reset and account deletion.

## Tests
Run `npm test`. API route tests use a fake in-memory pool and do not require a live PostgreSQL server.


## Gamification

Daily missions are calculated and awarded on the server when a lesson is completed. Current missions: complete one lesson (+15 XP), earn 50 lesson XP (+10 XP), and complete three lessons (+25 XP). Mission claims are stored per calendar day and are protected by the progress-row transaction, so duplicate lesson submissions cannot grant rewards twice. Five achievement badges are currently derived from completed lesson totals and the current streak. Daily mission progress resets in the API view when the database calendar date changes.

Migration `003_gamification.sql` adds the daily mission counters and claim ledger. Fresh Docker databases apply all files in `server/migrations` in filename order. Existing databases must apply the new migration once before deploying the updated API.


## Hearts recovery

Hearts recover automatically at one heart per 30 minutes, up to five. `GET /api/me` refreshes the server-side balance and returns `heartsNextAt`; the frontend displays a countdown and refreshes the profile when it reaches zero. The server remains authoritative and rejects lesson completion while the account has zero hearts. Existing databases must apply `004_hearts_regeneration.sql` once before using the updated API.
