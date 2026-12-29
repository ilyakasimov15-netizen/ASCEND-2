import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { registerSchema, loginSchema, hashPassword, verifyPassword, signAccessToken } from './security.js';
import { requireAuth } from './auth-middleware.js';

export function createApp({ pool, config }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: config.CORS_ORIGIN.split(',').map(v => v.trim()), credentials: false }));
  app.use(express.json({ limit: '20kb' }));

  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false });
  app.get('/api/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok', service: 'ascend-2-api', database: 'connected' });
    } catch {
      res.status(503).json({ status: 'degraded', service: 'ascend-2-api', database: 'unavailable' });
    }
  });

  app.post('/api/auth/register', authLimiter, async (req, res, next) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Check email and password requirements', fields: parsed.error.flatten().fieldErrors } });
    try {
      const passwordHash = await hashPassword(parsed.data.password);
      const client = await pool.connect();
      let user;
      try {
        await client.query('BEGIN');
        const result = await client.query(
          'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, created_at',
          [parsed.data.email, passwordHash]
        );
        user = result.rows[0];
        await client.query('INSERT INTO user_progress (user_id) VALUES ($1)', [user.id]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23505') return res.status(409).json({ error: { code: 'EMAIL_TAKEN', message: 'An account with this email already exists' } });
        throw error;
      } finally {
        client.release();
      }
      const accessToken = signAccessToken(user, config.JWT_SECRET);
      return res.status(201).json({ user: { id: user.id, email: user.email, createdAt: user.created_at }, accessToken, tokenType: 'Bearer', expiresIn: 900 });
    } catch (error) { return next(error); }
  });

  app.post('/api/auth/login', authLimiter, async (req, res, next) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Enter a valid email and password' } });
    try {
      const result = await pool.query('SELECT id, email, password_hash, created_at FROM users WHERE email = $1', [parsed.data.email]);
      const user = result.rows[0];
      if (!user || !(await verifyPassword(parsed.data.password, user.password_hash))) {
        return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect' } });
      }
      const accessToken = signAccessToken(user, config.JWT_SECRET);
      return res.json({ user: { id: user.id, email: user.email, createdAt: user.created_at }, accessToken, tokenType: 'Bearer', expiresIn: 900 });
    } catch (error) { return next(error); }
  });

  app.get('/api/me', requireAuth(config.JWT_SECRET), async (req, res, next) => {
    try {
      const result = await pool.query(
        'SELECT u.id, u.email, u.created_at, p.xp, p.streak, p.hearts, p.level FROM users u JOIN user_progress p ON p.user_id = u.id WHERE u.id = $1',
        [req.auth.userId]
      );
      if (!result.rows[0]) return res.status(404).json({ error: { code: 'USER_NOT_FOUND', message: 'User not found' } });
      const row = result.rows[0];
      return res.json({ user: { id: row.id, email: row.email, createdAt: row.created_at }, progress: { xp: row.xp, streak: row.streak, hearts: row.hearts, level: row.level } });
    } catch (error) { return next(error); }
  });

  app.use((req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } }));
  app.use((error, _req, res, _next) => {
    if (config.NODE_ENV !== 'production') console.error(error);
    return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' } });
  });
  return app;
}
