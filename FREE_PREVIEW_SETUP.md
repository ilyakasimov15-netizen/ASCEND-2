# Free preview deployment

This branch is prepared for a personal test deployment using free tiers only:

- Frontend: Cloudflare Pages (Vite static build)
- API: Render Web Service, Free plan (Express)
- Database: Neon Free, project `ascend2-dev`, branch `dev`

No Vercel service is required.

## 1. Deploy the API on Render

Create a Web Service from this repository:

- Branch: `deploy/free-vercel-neon-preview`
- Runtime: Node
- Region: Frankfurt
- Plan: Free
- Build command: `npm install`
- Start command: `npm run start:api`
- Health check path: `/api/health`

Set these environment variables in Render (never commit secrets):

- `NODE_ENV` = `production`
- `DATABASE_URL` = Neon connection string for project `ascend2-dev`, branch `dev`, database `ascend2`, role `ascend2_app`
- `JWT_SECRET` = a random secret of at least 32 characters
- `PGSSL` = `true`
- `PG_POOL_MAX` = `3`
- `CORS_ORIGIN` = the exact Cloudflare Pages URL (set after step 2)

Render Free services may spin down when idle; the first request after inactivity can be delayed.

## 2. Deploy the frontend on Cloudflare Pages

Create a Pages project from the same repository and branch:

- Framework preset: Vite
- Build command: `npm run build`
- Build output directory: `dist`
- Environment variable: `VITE_API_BASE_URL` = the Render service URL, without a trailing slash

After the first Pages deployment, copy its exact `.pages.dev` URL into Render's `CORS_ORIGIN` variable and redeploy the API.

## 3. Verify

Open `https://<render-service>.onrender.com/api/health`. It should return status `ok` and database `connected`.

## Safety

- This setup is for a separate development preview, not production.
- Neon migrations 001–007 are applied only to the dedicated development database.
- Do not connect production data or merge this branch into `main` without a separate review.
- Keep all services on their explicitly free plans. Do not enter payment details or upgrade.
