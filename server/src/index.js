import { getConfig } from './config.js';
import { createPool } from './db.js';
import { createApp } from './app.js';

const config = getConfig();
const pool = createPool(config.DATABASE_URL);
const app = createApp({ pool, config });
const server = app.listen(config.PORT, () => {
  console.log(`ASCEND 2 API listening on port ${config.PORT}`);
});

async function shutdown(signal) {
  console.log(`Received ${signal}; shutting down`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
