import pg from 'pg';
const { Pool } = pg;

export function createPool(connectionString) {
  return new Pool({
    connectionString,
    // Small default keeps serverless instances within free database connection limits.
    max: Math.max(1, Math.min(10, Number(process.env.PG_POOL_MAX || 3))),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: true } : undefined
  });
}
