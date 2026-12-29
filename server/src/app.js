import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { registerSchema, loginSchema, hashPassword, verifyPassword, signAccessToken } from './security.js';
import { requireAuth } from './auth-middleware.js';
import { lessonCatalog, getLevel, normalizeAnswer } from './learning.js';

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
    if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Проверь email и требования к паролю', fields: parsed.error.flatten().fieldErrors } });
    try {
      const passwordHash = await hashPassword(parsed.data.password);
      const client = await pool.connect();
      let user;
      try {
        await client.query('BEGIN');
        const result = await client.query('INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, created_at', [parsed.data.email, passwordHash]);
        user = result.rows[0];
        await client.query('INSERT INTO user_progress (user_id) VALUES ($1)', [user.id]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23505') return res.status(409).json({ error: { code: 'EMAIL_TAKEN', message: 'Аккаунт с таким email уже существует' } });
        throw error;
      } finally { client.release(); }
      const accessToken = signAccessToken(user, config.JWT_SECRET);
      return res.status(201).json({ user: { id: user.id, email: user.email, createdAt: user.created_at }, accessToken, tokenType: 'Bearer', expiresIn: 900 });
    } catch (error) { return next(error); }
  });

  app.post('/api/auth/login', authLimiter, async (req, res, next) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Введи корректный email и пароль' } });
    try {
      const result = await pool.query('SELECT id, email, password_hash, created_at FROM users WHERE email = $1', [parsed.data.email]);
      const user = result.rows[0];
      if (!user || !(await verifyPassword(parsed.data.password, user.password_hash))) {
        return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Неверный email или пароль' } });
      }
      const accessToken = signAccessToken(user, config.JWT_SECRET);
      return res.json({ user: { id: user.id, email: user.email, createdAt: user.created_at }, accessToken, tokenType: 'Bearer', expiresIn: 900 });
    } catch (error) { return next(error); }
  });

  app.get('/api/me', requireAuth(config.JWT_SECRET), async (req, res, next) => {
    try {
      const result = await pool.query('SELECT u.id, u.email, u.created_at, p.xp, p.streak, p.hearts, p.level, p.completed_lessons FROM users u JOIN user_progress p ON p.user_id = u.id WHERE u.id = $1', [req.auth.userId]);
      if (!result.rows[0]) return res.status(404).json({ error: { code: 'USER_NOT_FOUND', message: 'Пользователь не найден' } });
      const row = result.rows[0];
      return res.json({ user: { id: row.id, email: row.email, createdAt: row.created_at }, progress: { xp: row.xp, streak: row.streak, hearts: row.hearts, level: row.level, completed: row.completed_lessons || [] } });
    } catch (error) { return next(error); }
  });

  app.post('/api/me/answers/incorrect', requireAuth(config.JWT_SECRET), async (req, res, next) => {
    try {
      const result = await pool.query(
        'UPDATE user_progress SET hearts = GREATEST(0, hearts - 1), updated_at = NOW() WHERE user_id = $1 RETURNING xp, streak, hearts, level, completed_lessons',
        [req.auth.userId]
      );
      if (!result.rows[0]) return res.status(404).json({ error: { code: 'PROGRESS_NOT_FOUND', message: 'Прогресс не найден' } });
      const p = result.rows[0];
      return res.json({ progress: { xp:p.xp, streak:p.streak, hearts:p.hearts, level:p.level, completed:p.completed_lessons || [] } });
    } catch (error) { return next(error); }
  });

  app.post('/api/me/lessons/:lessonId/complete', requireAuth(config.JWT_SECRET), async (req, res, next) => {
    const lesson = lessonCatalog[req.params.lessonId];
    if (!lesson) return res.status(404).json({ error: { code: 'LESSON_NOT_FOUND', message: 'Урок не найден' } });
    const submission = z.object({ answers: z.array(z.string().max(200)).length(lesson.answers.length) }).safeParse(req.body);
    if (!submission.success) return res.status(400).json({ error: { code: 'INVALID_ANSWERS', message: 'Ответь на все упражнения урока' } });
    const isCorrect = submission.data.answers.every((answer, index) => normalizeAnswer(answer) === normalizeAnswer(lesson.answers[index]));
    if (!isCorrect) return res.status(422).json({ error: { code: 'ANSWERS_INCORRECT', message: 'Не все ответы верны. Проверь упражнения и попробуй снова.' } });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query('SELECT xp, streak, hearts, completed_lessons, last_activity_date FROM user_progress WHERE user_id = $1 FOR UPDATE', [req.auth.userId]);
      if (!current.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: { code: 'PROGRESS_NOT_FOUND', message: 'Прогресс не найден' } });
      }
      const row = current.rows[0];
      const completed = Array.isArray(row.completed_lessons) ? row.completed_lessons : [];
      if (completed.includes(req.params.lessonId)) {
        await client.query('COMMIT');
        return res.json({ alreadyCompleted: true, progress: { xp: row.xp, streak: row.streak, hearts: row.hearts, level: getLevel(row.xp), completed } });
      }
      const dates = await client.query("SELECT CURRENT_DATE::text AS today, (CURRENT_DATE - 1)::text AS yesterday");
      const { today, yesterday } = dates.rows[0];
      const last = row.last_activity_date ? String(row.last_activity_date).slice(0, 10) : null;
      const streak = last === today ? row.streak : last === yesterday ? row.streak + 1 : 1;
      const xp = row.xp + lesson.xp;
      const nextCompleted = [...completed, req.params.lessonId];
      const updated = await client.query(
        'UPDATE user_progress SET xp = $2, streak = $3, hearts = LEAST(5, hearts + 1), level = $4, completed_lessons = $5::jsonb, last_activity_date = CURRENT_DATE, updated_at = NOW() WHERE user_id = $1 RETURNING xp, streak, hearts, level, completed_lessons',
        [req.auth.userId, xp, streak, getLevel(xp), JSON.stringify(nextCompleted)]
      );
      await client.query('COMMIT');
      const p = updated.rows[0];
      return res.json({ alreadyCompleted: false, awardedXp: lesson.xp, progress: { xp: p.xp, streak: p.streak, hearts: p.hearts, level: p.level, completed: p.completed_lessons } });
    } catch (error) {
      await client.query('ROLLBACK');
      return next(error);
    } finally { client.release(); }
  });

  app.use((req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Маршрут не найден' } }));
  app.use((error, _req, res, _next) => {
    if (config.NODE_ENV !== 'production') console.error(error);
    return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Внутренняя ошибка сервера' } });
  });
  return app;
}
