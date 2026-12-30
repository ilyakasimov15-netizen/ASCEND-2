import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { registerSchema, loginSchema, hashPassword, verifyPassword, signAccessToken } from './security.js';
import { requireAuth } from './auth-middleware.js';
import { lessonCatalog, getLevel, normalizeAnswer } from './learning.js';
import { createReviewCard, scheduleReview, serializeReviewCard } from './review-scheduler.js';
import { buildAiraRecommendation } from './aira.js';

const MISSION_DEFINITIONS = [
  { id:'daily_lesson', title:'Первый шаг', description:'Заверши 1 урок', target:1, reward:15, metric:'lessons' },
  { id:'daily_xp', title:'Набери темп', description:'Получи 50 XP за уроки', target:50, reward:10, metric:'xp' },
  { id:'daily_three', title:'Полное погружение', description:'Заверши 3 урока', target:3, reward:25, metric:'lessons' }
];

function buildMissions(row) {
  const sameDay = !row.today || (row.daily_mission_date && String(row.daily_mission_date).slice(0, 10) === row.today);
  const claims = sameDay && Array.isArray(row.daily_mission_claims) ? row.daily_mission_claims : [];
  return MISSION_DEFINITIONS.map(m => ({ id:m.id, title:m.title, description:m.description, target:m.target, reward:m.reward, progress:Math.min(m.target, m.metric === 'xp' ? Number(sameDay ? row.daily_xp_earned || 0 : 0) : Number(sameDay ? row.daily_lessons_completed || 0 : 0)), claimed:claims.includes(m.id) }));
}

async function refreshHearts(db, userId) {
  return db.query(`
    UPDATE user_progress
    SET hearts = CASE
          WHEN hearts_next_at IS NULL OR hearts >= 5 THEN hearts
          ELSE LEAST(5, hearts + GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (NOW() - hearts_next_at)) / 1800)::int + 1))
        END,
        hearts_next_at = CASE
          WHEN hearts_next_at IS NULL OR hearts >= 5 THEN NULL
          WHEN LEAST(5, hearts + GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (NOW() - hearts_next_at)) / 1800)::int + 1)) >= 5 THEN NULL
          ELSE hearts_next_at + (GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (NOW() - hearts_next_at)) / 1800)::int + 1) * INTERVAL '30 minutes')
        END,
        updated_at = NOW()
    WHERE user_id = $1
    RETURNING hearts, hearts_next_at
  `, [userId]);
}

function buildAchievements(row) {
  const count = Array.isArray(row.completed_lessons) ? row.completed_lessons.length : 0;
  const candidates = [
    { id:'first_lesson', title:'Первый шаг', description:'Заверши первый урок', unlocked:count >= 1 },
    { id:'five_lessons', title:'В движении', description:'Заверши 5 уроков', unlocked:count >= 5 },
    { id:'ten_lessons', title:'Постоянство', description:'Заверши 10 уроков', unlocked:count >= 10 },
    { id:'three_day_streak', title:'Три дня подряд', description:'Сохрани серию из 3 дней', unlocked:Number(row.streak || 0) >= 3 },
    { id:'seven_day_streak', title:'Неделя ритма', description:'Сохрани серию из 7 дней', unlocked:Number(row.streak || 0) >= 7 }
  ];
  return candidates.map(({id,title,description,unlocked}) => ({id,title,description,unlocked}));
}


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
      await refreshHearts(pool, req.auth.userId);
      const result = await pool.query('SELECT u.id, u.email, u.created_at, p.xp, p.streak, p.hearts, p.hearts_next_at, p.level, p.completed_lessons, p.daily_mission_date, p.daily_lessons_completed, p.daily_xp_earned, p.daily_mission_claims, CURRENT_DATE::text AS today FROM users u JOIN user_progress p ON p.user_id = u.id WHERE u.id = $1', [req.auth.userId]);
      if (!result.rows[0]) return res.status(404).json({ error: { code: 'USER_NOT_FOUND', message: 'Пользователь не найден' } });
      const row = result.rows[0];
      return res.json({ user: { id: row.id, email: row.email, createdAt: row.created_at }, progress: { xp: row.xp, streak: row.streak, hearts: row.hearts, heartsNextAt: row.hearts_next_at, level: row.level, completed: row.completed_lessons || [], missions: buildMissions(row), achievements: buildAchievements(row) } });
    } catch (error) { return next(error); }
  });

  app.post('/api/me/answers/incorrect', requireAuth(config.JWT_SECRET), async (req, res, next) => {
    try {
      await refreshHearts(pool, req.auth.userId);
      const result = await pool.query(
        'UPDATE user_progress SET hearts = GREATEST(0, hearts - 1), hearts_next_at = CASE WHEN hearts >= 5 THEN NOW() + INTERVAL \'30 minutes\' WHEN hearts_next_at IS NULL THEN NOW() + INTERVAL \'30 minutes\' ELSE hearts_next_at END, updated_at = NOW() WHERE user_id = $1 RETURNING xp, streak, hearts, hearts_next_at, level, completed_lessons, daily_mission_date, daily_lessons_completed, daily_xp_earned, daily_mission_claims',
        [req.auth.userId]
      );
      if (!result.rows[0]) return res.status(404).json({ error: { code: 'PROGRESS_NOT_FOUND', message: 'Прогресс не найден' } });
      const p = result.rows[0];
      return res.json({ progress: { xp:p.xp, streak:p.streak, hearts:p.hearts, heartsNextAt:p.hearts_next_at, level:p.level, completed:p.completed_lessons || [], missions:buildMissions(p), achievements:buildAchievements(p) } });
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
      await refreshHearts(client, req.auth.userId);
      const current = await client.query('SELECT xp, streak, hearts, hearts_next_at, completed_lessons, last_activity_date, daily_mission_date, daily_lessons_completed, daily_xp_earned, daily_mission_claims FROM user_progress WHERE user_id = $1 FOR UPDATE', [req.auth.userId]);
      if (!current.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: { code: 'PROGRESS_NOT_FOUND', message: 'Прогресс не найден' } });
      }
      const row = current.rows[0];
      const completed = Array.isArray(row.completed_lessons) ? row.completed_lessons : [];
      if (completed.includes(req.params.lessonId)) {
        await client.query('COMMIT');
        return res.json({ alreadyCompleted: true, progress: { xp: row.xp, streak: row.streak, hearts: row.hearts, heartsNextAt: row.hearts_next_at, level: getLevel(row.xp), completed, missions:buildMissions(row), achievements:buildAchievements(row) } });
      }
      if (Number(row.hearts) <= 0) {
        await client.query('COMMIT');
        return res.status(423).json({ error: { code: 'HEARTS_EMPTY', message: 'Жизни закончились. Дождись восстановления.' }, heartsNextAt: row.hearts_next_at });
      }
      const dates = await client.query("SELECT CURRENT_DATE::text AS today, (CURRENT_DATE - 1)::text AS yesterday");
      const { today, yesterday } = dates.rows[0];
      const last = row.last_activity_date ? String(row.last_activity_date).slice(0, 10) : null;
      const streak = last === today ? row.streak : last === yesterday ? row.streak + 1 : 1;
      const nextCompleted = [...completed, req.params.lessonId];
      const sameDay = row.daily_mission_date && String(row.daily_mission_date).slice(0, 10) === today;
      const dailyLessons = (sameDay ? Number(row.daily_lessons_completed || 0) : 0) + 1;
      const dailyXp = (sameDay ? Number(row.daily_xp_earned || 0) : 0) + lesson.xp;
      const claims = sameDay && Array.isArray(row.daily_mission_claims) ? [...row.daily_mission_claims] : [];
      let missionBonus = 0;
      for (const mission of MISSION_DEFINITIONS) {
        const value = mission.metric === 'xp' ? dailyXp : dailyLessons;
        if (value >= mission.target && !claims.includes(mission.id)) {
          claims.push(mission.id);
          missionBonus += mission.reward;
        }
      }
      const xp = Number(row.xp) + lesson.xp + missionBonus;
      await client.query(
        `INSERT INTO league_score_events (user_id, season_start, event_key, xp)
         VALUES ($1, date_trunc('week', CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date, $2, $3)
         ON CONFLICT (user_id, season_start, event_key) DO NOTHING`,
        [req.auth.userId, req.params.lessonId, lesson.xp]
      );
      const updated = await client.query(
        `UPDATE user_progress SET xp = $2, streak = $3, hearts = LEAST(5, hearts + 1), hearts_next_at = CASE WHEN hearts + 1 >= 5 THEN NULL ELSE COALESCE(hearts_next_at, NOW() + INTERVAL '30 minutes') END, level = $4, completed_lessons = $5::jsonb, last_activity_date = CURRENT_DATE, daily_mission_date = CURRENT_DATE, daily_lessons_completed = $6, daily_xp_earned = $7, daily_mission_claims = $8::jsonb, updated_at = NOW() WHERE user_id = $1 RETURNING xp, streak, hearts, hearts_next_at, level, completed_lessons, daily_mission_date, daily_lessons_completed, daily_xp_earned, daily_mission_claims`,
        [req.auth.userId, xp, streak, getLevel(xp), JSON.stringify(nextCompleted), dailyLessons, dailyXp, JSON.stringify(claims)]
      );
      await client.query('COMMIT');
      const p = updated.rows[0];
      return res.json({ alreadyCompleted: false, awardedXp: lesson.xp, missionBonus, progress: { xp: p.xp, streak: p.streak, hearts: p.hearts, heartsNextAt: p.hearts_next_at, level: p.level, completed: p.completed_lessons, missions: buildMissions(p), achievements: buildAchievements(p) } });
    } catch (error) {
      await client.query('ROLLBACK');
      return next(error);
    } finally { client.release(); }
  });

  app.get('/api/me/league', requireAuth(config.JWT_SECRET), async (req, res, next) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const dates = await client.query("SELECT date_trunc('week', CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date AS season_start, (date_trunc('week', CURRENT_DATE) + INTERVAL '7 days')::date AS season_end");
      const { season_start, season_end } = dates.rows[0];
      let membership = await client.query(
        'SELECT division_no, tier_no, tier_change FROM league_memberships WHERE user_id = $1 AND season_start = $2',
        [req.auth.userId, season_start]
      );
      if (!membership.rows[0]) {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [String(season_start)]);
        const previous = await client.query(
          `WITH last_membership AS (
             SELECT season_start, tier_no, division_no
             FROM league_memberships
             WHERE user_id = $2 AND season_start < $1
             ORDER BY season_start DESC
             LIMIT 1
           ), standings AS (
             SELECT members.user_id, members.tier_no,
                    ROW_NUMBER() OVER (
                      ORDER BY COALESCE(SUM(events.xp), 0) DESC, MIN(members.joined_at) ASC, members.user_id ASC
                    ) AS rank,
                    COUNT(*) OVER () AS total
             FROM league_memberships members
             JOIN last_membership prior
               ON members.season_start = prior.season_start
              AND members.tier_no = prior.tier_no
              AND members.division_no = prior.division_no
             LEFT JOIN league_score_events events
               ON events.user_id = members.user_id AND events.season_start = members.season_start
             GROUP BY members.user_id, members.tier_no, members.division_no
           )
           SELECT tier_no, rank, total FROM standings WHERE user_id = $2`,
          [season_start, req.auth.userId]
        );
        let tierNo = 1;
        let tierChange = 0;
        if (previous.rows[0]) {
          const prior = previous.rows[0];
          const previousTierNo = Number(prior.tier_no);
          tierNo = previousTierNo;
          const rank = Number(prior.rank);
          const total = Number(prior.total);
          if (total >= 10 && rank <= 5 && tierNo < 4) tierNo += 1;
          else if (total >= 10 && rank > total - 5 && tierNo > 1) tierNo -= 1;
          tierChange = tierNo - previousTierNo;
        }
        const slot = await client.query(
          `SELECT candidate.division_no
           FROM generate_series(1, 10000) AS candidate(division_no)
           LEFT JOIN league_memberships members
             ON members.season_start = $1
            AND members.tier_no = $2
            AND members.division_no = candidate.division_no
           GROUP BY candidate.division_no
           HAVING COUNT(members.user_id) < 30
           ORDER BY candidate.division_no
           LIMIT 1`,
          [season_start, tierNo]
        );
        if (!slot.rows[0]) throw new Error('No available league division slot');
        const divisionNo = Number(slot.rows[0].division_no);
        await client.query(
          'INSERT INTO league_memberships (user_id, season_start, tier_no, division_no, tier_change) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (user_id, season_start) DO NOTHING',
          [req.auth.userId, season_start, tierNo, divisionNo, tierChange]
        );
        membership = await client.query(
          'SELECT division_no, tier_no, tier_change FROM league_memberships WHERE user_id = $1 AND season_start = $2',
          [req.auth.userId, season_start]
        );
      }
      const divisionNo = Number(membership.rows[0].division_no);
      const tierNo = Number(membership.rows[0].tier_no);
      const scores = await client.query(
        `SELECT members.user_id, COALESCE(SUM(events.xp), 0)::int AS xp,
                MIN(members.joined_at) AS joined_at
         FROM league_memberships members
         LEFT JOIN league_score_events events
           ON events.user_id = members.user_id AND events.season_start = members.season_start
         WHERE members.season_start = $1 AND members.tier_no = $2 AND members.division_no = $3
         GROUP BY members.user_id
         ORDER BY xp DESC, joined_at ASC
         LIMIT 30`,
        [season_start, tierNo, divisionNo]
      );
      await client.query('COMMIT');
      const leaderboard = scores.rows.map((row, index) => ({
        rank: index + 1,
        userId: row.user_id,
        displayName: 'Ascender ' + String(row.user_id).replace(/-/g, '').slice(0, 4).toUpperCase(),
        xp: Number(row.xp),
        isCurrentUser: row.user_id === req.auth.userId
      }));
      return res.json({
        season: { startsAt: season_start, endsAt: season_end },
        division: { number: divisionNo, tier: tierNo, change: Number(membership.rows[0].tier_change || 0), name: ['Bronze', 'Silver', 'Gold', 'Platinum'][tierNo - 1] },
        leaderboard,
        currentUser: leaderboard.find(member => member.isCurrentUser) || null
      });
    } catch (error) {
      await client.query('ROLLBACK');
      return next(error);
    } finally { client.release(); }
  });

  app.get('/api/me/aira', requireAuth(config.JWT_SECRET), async (req, res, next) => {
    try {
      const progress = await pool.query('SELECT completed_lessons, hearts FROM user_progress WHERE user_id = $1', [req.auth.userId]);
      if (!progress.rows[0]) return res.status(404).json({ error: { code: 'PROGRESS_NOT_FOUND', message: 'Прогресс не найден' } });
      const due = await pool.query(
        `SELECT content_id AS "lessonId" FROM review_cards WHERE user_id = $1 AND due_at <= NOW() ORDER BY due_at ASC LIMIT 10`,
        [req.auth.userId]
      );
      return res.json({ recommendation: buildAiraRecommendation({ completedLessons: progress.rows[0].completed_lessons || [], dueReviews: due.rows, hearts: Number(progress.rows[0].hearts) }) });
    } catch (error) { return next(error); }
  });

  app.get('/api/me/reviews', requireAuth(config.JWT_SECRET), async (req, res, next) => {
    try {
      const result = await pool.query(
        `SELECT completed.lesson_id AS content_id, rc.card_state,
                COALESCE(rc.due_at, NOW()) AS due_at,
                COALESCE(rc.review_count, 0) AS review_count
         FROM user_progress p
         CROSS JOIN LATERAL jsonb_array_elements_text(p.completed_lessons) AS completed(lesson_id)
         LEFT JOIN review_cards rc ON rc.user_id = p.user_id AND rc.content_id = completed.lesson_id
         WHERE p.user_id = $1 AND (rc.content_id IS NULL OR rc.due_at <= NOW())
         ORDER BY COALESCE(rc.due_at, NOW()) ASC LIMIT 50`,
        [req.auth.userId]
      );
      return res.json({ reviews: result.rows.map(row => ({
        lessonId: row.content_id,
        dueAt: row.due_at,
        reviewCount: Number(row.review_count),
        state: row.card_state
      })) });
    } catch (error) { return next(error); }
  });

  app.post('/api/me/reviews/:lessonId', requireAuth(config.JWT_SECRET), async (req, res, next) => {
    const lessonId = req.params.lessonId;
    if (!lessonCatalog[lessonId]) {
      return res.status(404).json({ error: { code: 'LESSON_NOT_FOUND', message: 'Материал не найден' } });
    }
    const submission = z.object({ rating: z.enum(['again', 'hard', 'good', 'easy']) }).safeParse(req.body);
    if (!submission.success) {
      return res.status(400).json({ error: { code: 'INVALID_REVIEW_RATING', message: 'Оцени повторение: again, hard, good или easy' } });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const progress = await client.query(
        'SELECT completed_lessons FROM user_progress WHERE user_id = $1 FOR UPDATE',
        [req.auth.userId]
      );
      if (!progress.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: { code: 'PROGRESS_NOT_FOUND', message: 'Прогресс не найден' } });
      }
      const completed = Array.isArray(progress.rows[0].completed_lessons) ? progress.rows[0].completed_lessons : [];
      if (!completed.includes(lessonId)) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: { code: 'LESSON_NOT_COMPLETED', message: 'Сначала заверши этот материал' } });
      }

      const stored = await client.query(
        'SELECT card_state, due_at, review_count FROM review_cards WHERE user_id = $1 AND content_id = $2 FOR UPDATE',
        [req.auth.userId, lessonId]
      );
      const now = new Date();
      if (stored.rows[0] && new Date(stored.rows[0].due_at).getTime() > now.getTime()) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: { code: 'REVIEW_NOT_DUE', message: 'Повторение ещё не наступило' } });
      }
      const previousCard = stored.rows[0] ? stored.rows[0].card_state : createReviewCard(now);
      const scheduled = scheduleReview(previousCard, submission.data.rating, now);
      const state = serializeReviewCard(scheduled.card);
      const saved = await client.query(
        `INSERT INTO review_cards (user_id, content_id, card_state, due_at, last_review_at, last_rating, review_count)
         VALUES ($1, $2, $3::jsonb, $4, $5, $6, 1)
         ON CONFLICT (user_id, content_id) DO UPDATE
         SET card_state = EXCLUDED.card_state, due_at = EXCLUDED.due_at,
             last_review_at = EXCLUDED.last_review_at, last_rating = EXCLUDED.last_rating,
             review_count = review_cards.review_count + 1, updated_at = NOW()
         RETURNING content_id, card_state, due_at, review_count`,
        [req.auth.userId, lessonId, JSON.stringify(state), scheduled.card.due, now, submission.data.rating]
      );
      await client.query('COMMIT');
      const row = saved.rows[0];
      return res.json({
        review: {
          lessonId: row.content_id,
          state: row.card_state,
          dueAt: row.due_at,
          reviewCount: Number(row.review_count),
          rating: submission.data.rating
        }
      });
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
