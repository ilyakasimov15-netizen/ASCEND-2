# ASCEND 2

Independent personal-growth learning platform. This repository is separate from the original ASCEND project.

## Current foundation

### Frontend
- React + TypeScript + Vite
- Responsive desktop/mobile interface
- Learning path with interactive multiple-choice lessons
- Local demo progress: XP, levels, hearts and completed lessons
- Dashboard, profile, learning path and leagues placeholder

### Backend foundation
- Express API with PostgreSQL
- Registration and login endpoints
- bcrypt password hashing
- Short-lived JWT access tokens (15 minutes)
- Authenticated profile/progress endpoint
- Parameterized SQL queries, request validation, rate limiting, Helmet and CORS
- Initial database migration and automated security unit tests

## Run locally

Requirements: Node.js 22+ and PostgreSQL 15+.

```bash
npm install
cp .env.example .env
# Set DATABASE_URL and a unique JWT_SECRET (32+ characters) in .env
psql "$DATABASE_URL" -f server/migrations/001_initial.sql
npm run dev:api
```

In another terminal:
```bash
npm run dev
```

Run checks:
```bash
npm test
npm run build
```

## API
- `GET /api/health`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/me` (Bearer access token)

See [server/README.md](server/README.md) for backend details.

## Not production-ready yet
No production database or hosting has been provisioned. Email verification, refresh-token rotation, password reset, account deletion, audit logging, full learning persistence, social features, payments, admin tooling and AI integration remain future stages. Never commit real secrets. Production deployment requires separate approval.
