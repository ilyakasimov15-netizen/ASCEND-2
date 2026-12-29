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

The PostgreSQL container applies migrations 001–007 automatically on its first start with an empty volume. For an existing database, apply each migration that has not yet been run, in order. In particular, apply migrations 003, 004, 005, 006 and 007 before starting this version of the API:
`psql "$DATABASE_URL" -f server/migrations/003_gamification.sql`
`psql "$DATABASE_URL" -f server/migrations/004_hearts_regeneration.sql`
`psql "$DATABASE_URL" -f server/migrations/005_review_cards.sql`
`psql "$DATABASE_URL" -f server/migrations/006_weekly_leagues.sql`\n`psql "$DATABASE_URL" -f server/migrations/007_league_tiers.sql`.

## Endpoints
- `GET /api/health` — API and database health.
- `POST /api/auth/register` — create account and initial progress.
- `POST /api/auth/login` — issue 15-minute access token.
- `GET /api/me` — current account and server progress; requires Bearer token.
- `POST /api/me/answers/incorrect` — decrement hearts after an incorrect answer.
- `POST /api/me/lessons/:lessonId/complete` — validate submitted answers and award server-calculated XP.
- `GET /api/me/league` — return the authenticated user's weekly division and leaderboard.
- `GET /api/me/reviews` — list due review cards for the authenticated user.
- `POST /api/me/reviews/:lessonId` — submit an FSRS rating (`again`, `hard`, `good`, `easy`) for a completed lesson.

The initial server lesson catalog contains `focus` (25 XP; two answer checks) and `body` (30 XP; one answer check). Duplicate lesson completion does not award XP twice. Daily streak changes are calculated using the database date.

Passwords are hashed with bcrypt. SQL uses parameterized queries. Auth endpoints are rate limited. Access tokens last 15 minutes and are held in browser sessionStorage for this prototype. A production release should move to Secure/HttpOnly/SameSite cookies with refresh-token rotation and CSRF protection, plus email verification, password reset and account deletion.

## Tests
Run `npm test`. API route tests use a fake in-memory pool and do not require a live PostgreSQL server.


## Gamification

Daily missions are calculated and awarded on the server when a lesson is completed. Current missions: complete one lesson (+15 XP), earn 50 lesson XP (+10 XP), and complete three lessons (+25 XP). Mission claims are stored per calendar day and are protected by the progress-row transaction, so duplicate lesson submissions cannot grant rewards twice. Five achievement badges are currently derived from completed lesson totals and the current streak. Daily mission progress resets in the API view when the database calendar date changes.

Migration `003_gamification.sql` adds the daily mission counters and claim ledger. Fresh Docker databases apply all files in `server/migrations` in filename order. Existing databases must apply the new migration once before deploying the updated API.


## Hearts recovery

Hearts recover automatically at one heart per 30 minutes, up to five. `GET /api/me` refreshes the server-side balance and returns `heartsNextAt`; the frontend displays a countdown and refreshes the profile when it reaches zero. The server remains authoritative and rejects lesson completion while the account has zero hearts. Existing databases must apply `004_hearts_regeneration.sql` once before using the updated API.


## Personalized review scheduling

The API uses the MIT-licensed `ts-fsrs@5.2.0` package to schedule review intervals. A user can only review a lesson already present in their server-owned completed lesson list. The server loads the saved card state, calculates the next interval and stores the updated state in `review_cards`; clients never submit or control scheduler state. Review submissions do not award XP or consume hearts.

Migration `005_review_cards.sql` creates per-user, per-lesson review state and a due-date index. The migration file is committed but must be applied to an existing database before using these endpoints. It is not run automatically against any existing or production database.


## Weekly leagues

Weekly divisions are assigned server-side in groups of up to 30 users. League XP is recorded in a separate event ledger only when a lesson is newly completed; duplicate completions cannot create duplicate score events. Public leaderboard labels are deterministic pseudonyms derived from user IDs and never expose email addresses. The season boundary uses the database's current week (Monday start). Migrations `006_weekly_leagues.sql` and `007_league_tiers.sql` must be applied to an existing database before using the league endpoint. At a new week, the top five players in divisions of at least ten members move up one tier and the bottom five move down one tier. Bronze is the entry tier and Platinum is the cap. A player keeps their tier if the previous division had fewer than ten members. No season-end XP rewards are included.
