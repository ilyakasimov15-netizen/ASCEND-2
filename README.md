# ASCEND 2

Independent personal-growth learning platform. This repository is separate from the original ASCEND project.

## Current foundation

### Frontend
- React + TypeScript + Vite; responsive desktop/mobile UI.
- Registration and login screens connected to the API.
- Session token held in sessionStorage for this prototype.
- Account profile and progress loaded from PostgreSQL.
- Learning path with choice, scenario, true/false, multi-select, ordering and fill-in exercises.
- Correct answers are submitted to the API; server validates the lesson submission before awarding XP.
- Incorrect answers reduce hearts on the server.
- Duplicate lesson completion cannot award XP twice.
- Dashboard, profile, review queue and weekly league leaderboard with Bronze, Silver, Gold and Platinum tiers.
- AIRA adaptive recommendation core prioritizes due reviews, then the next incomplete lesson, and suggests rest when hearts are empty.

### Backend
- Express API + PostgreSQL.
- Registration/login with bcrypt password hashing.
- 15-minute JWT access tokens and authenticated profile route.
- Server-owned lesson catalog, answer validation, XP and daily streak updates.
- Parameterized SQL, validation, rate limiting, Helmet and CORS.
- SQL migrations and automated API/security tests.

## Local setup

Requirements: Node.js 22+ and Docker Desktop.

```bash
npm install
cp .env.example .env
# Replace JWT_SECRET with a unique random value (32+ characters).
docker compose up -d postgres
npm run dev:api
```

In a second terminal run `npm run dev`. Vite proxies `/api` to localhost:8787.

For an existing local database created before migration 002, apply:
```bash
psql "$DATABASE_URL" -f server/migrations/002_learning_progress.sql
```

## Checks
```bash
npm test
npm run build
```

## API
- `GET /api/health`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/me`
- `GET /api/me/aira`
- `POST /api/me/answers/incorrect`
- `POST /api/me/lessons/:lessonId/complete`

## Current limits
The server-validated learning catalog currently contains six lessons across Intelligence, Fitness, Self-discipline and Career: focus, body, memory, habits, career and recovery. Each lesson has a server-owned answer key and XP reward. Exercise cards support six interaction formats: single choice, scenario, true/false, multi-select, ordered steps and fill-in. The weekly leagues system groups up to 30 users per division and promotes the top five / relegates the bottom five in divisions of at least ten members. No production database or hosting has been provisioned.

Before production: replace sessionStorage bearer tokens with Secure/HttpOnly/SameSite cookies and refresh-token rotation, add CSRF protection, email verification, password reset, account deletion, audit logs, monitoring, expand the content management system, and review deployment configuration. Never commit real secrets. Production deployment requires separate approval.
