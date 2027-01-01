# Free preview deployment

This branch is configured for a personal, non-commercial preview using free tiers:

- Frontend: Cloudflare Pages (Vite static build)
- API: Vercel Hobby (the repository's Express entry point at `server/src/index.js`)
- Database: Neon Free, project `ascend2-dev`, branch `dev`

## Vercel API project

Import this repository into Vercel and select branch `deploy/free-vercel-neon-preview`.
Vercel detects the Express backend from the root `index.js` entry point. Do not set a custom build command or output directory.

Set these Environment Variables for Preview and Production environments of this preview-only Vercel project:

- `NODE_ENV` = `production`
- `DATABASE_URL` = Neon connection string for project `ascend2-dev`, branch `dev`, database `ascend2`
- `JWT_SECRET` = a random secret of at least 32 characters (generate with `openssl rand -hex 32`)
- `PGSSL` = `true`
- `PG_POOL_MAX` = `3`
- `CORS_ORIGIN` = the exact Cloudflare Pages URL, for example `https://<your-pages-project>.pages.dev`

After saving the variables, redeploy and verify `https://<your-vercel-api-domain>/api/health` returns status `ok` and database `connected`.

## Cloudflare Pages frontend

Create a Pages project from the same repository and branch `deploy/free-vercel-neon-preview`:

- Framework preset: Vite
- Build command: `npm run build`
- Build output directory: `dist`
- Environment variable: `VITE_API_BASE_URL` = `https://<your-vercel-api-domain>`

After the first Pages deployment, copy its exact `.pages.dev` URL into Vercel's `CORS_ORIGIN` variable and redeploy the API.

## Notes

- This is a personal testing deployment. Vercel Hobby is free for personal, non-commercial use and has monthly usage limits.
- Neon database schema migrations 001–007 are applied only to the dedicated development database.
- Do not connect this preview to production data or merge this branch into `main` until separately reviewed.
