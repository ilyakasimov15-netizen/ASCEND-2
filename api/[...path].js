import { getConfig } from '../server/src/config.js';
import { createPool } from '../server/src/db.js';
import { createApp } from '../server/src/app.js';

// Vercel keeps this Express app warm between invocations when possible.
// The pool is shared per function instance and is intentionally small for Neon Free.
const config = getConfig();
const pool = createPool(config.DATABASE_URL);
pool.options.max = 3;
const app = createApp({ pool, config });

export default app;
