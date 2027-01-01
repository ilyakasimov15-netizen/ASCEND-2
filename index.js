import { getConfig } from './server/src/config.js';
import { createPool } from './server/src/db.js';
import { createApp } from './server/src/app.js';

// Vercel detects this root Express entry point and runs it as a serverless function.
const config = getConfig();
const pool = createPool(config.DATABASE_URL);
const app = createApp({ pool, config });

export default app;
