# ASCEND 2

Independent personal-growth learning platform. This repository is separate from the original ASCEND project.

## Current foundation

### Frontend
- React + TypeScript + Vite; responsive desktop/mobile UI.
- Registration and login screens connected to the API.
- Session token held in sessionStorage for this prototype.
- Profile and progress loaded from PostgreSQL through the API.
- Learning path with interactive multiple-choice lessons.
- Lesson rewards and completed lessons persisted server-side; XP is calculated by the server.
- Dashboard, profile and leagues placeholder.

### Backend
- Express API + PostgreSQL.
- Registration/login with bcrypt password hashing.
- 15-minute JWT access tokens and authenticated profile route.
- Server-owned lesson catalog and idempotent lesson-completion endpoint.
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
- `POST /api/me/lessons/:lessonId/complete`

## Current limits
The server lesson catalog currently contains `focus` (25 XP) and `body` (30 XP). The lesson endpoint validates the lesson ID and calculates XP server-side; lesson answer validation is not yet server-authoritative. The leagues screen is a placeholder. No production database or hosting has been provisioned.

Before production: replace sessionStorage bearer tokens with Secure/HttpOnly/SameSite cookies and refresh-token rotation, add CSRF protection, email verification, password reset, account deletion, audit logs, monitoring, full lesson/answer validation, and a reviewed deployment configuration. Never commit real secrets. Production deployment requires separate approval.
