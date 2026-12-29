import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';

function fakePool() {
  const users = new Map();
  const progress = new Map();
  const reviews = new Map();
  const pool = {
    async query(sql, values = []) {
      if (sql === 'SELECT 1') return { rows: [{ '?column?': 1 }] };
      if (sql.includes('FROM users WHERE email')) return { rows: [...users.values()].filter(u => u.email === values[0]) };
      if (sql.includes('SET hearts = CASE')) {
        const p=progress.get(values[0]);
        return { rows:p?[{hearts:p.hearts,hearts_next_at:p.hearts_next_at||null}]:[] };
      }
      if (sql.includes('UPDATE user_progress SET hearts = GREATEST')) {
        const p=progress.get(values[0]);
        if (!p) return { rows:[] };
        p.hearts=Math.max(0,p.hearts-1);
        if (p.hearts + 1 >= 5) p.hearts_next_at = new Date(Date.now()+1800000).toISOString();
        else if (!p.hearts_next_at) p.hearts_next_at = new Date(Date.now()+1800000).toISOString();
        return { rows:[{...p}] };
      }
      if (sql.includes('FROM user_progress p') && sql.includes('jsonb_array_elements_text')) {
        const p=progress.get(values[0]);
        if (!p) return { rows:[] };
        const rows=(p.completed_lessons||[]).map(lessonId=>{
          const stored=reviews.get(values[0]+':'+lessonId);
          return stored?{content_id:lessonId,card_state:stored.card_state,due_at:stored.due_at,review_count:stored.review_count}:{content_id:lessonId,card_state:null,due_at:new Date().toISOString(),review_count:0};
        }).filter(row=>new Date(row.due_at)<=new Date()).sort((a,b)=>new Date(a.due_at)-new Date(b.due_at)).slice(0,50);
        return { rows };
      }
      if (sql.includes('FROM users u JOIN user_progress')) {
        const u = users.get(values[0]); const p = progress.get(values[0]);
        return { rows: u && p ? [{ id:u.id,email:u.email,created_at:u.created_at,...p }] : [] };
      }
      throw new Error('Unexpected pool query: ' + sql);
    },
    async connect() {
      return {
        async query(sql, values = []) {
          if (['BEGIN','COMMIT','ROLLBACK'].includes(sql)) return { rows: [] };
          if (sql.includes('INSERT INTO users')) {
            if ([...users.values()].some(u => u.email === values[0])) {
              const error = new Error('duplicate'); error.code = '23505'; throw error;
            }
            const user = { id: crypto.randomUUID(), email: values[0], password_hash: values[1], created_at: new Date().toISOString() };
            users.set(user.id, user);
            return { rows: [user] };
          }
          if (sql.includes('INSERT INTO user_progress')) {
            progress.set(values[0], { xp:0, streak:0, hearts:5, level:1, completed_lessons:[], last_activity_date:null, daily_mission_date:null, daily_lessons_completed:0, daily_xp_earned:0, daily_mission_claims:[], hearts_next_at:null });
            return { rows: [] };
          }
          if (sql.includes('SET hearts = CASE')) {
            const p=progress.get(values[0]);
            return { rows:p?[{hearts:p.hearts,hearts_next_at:p.hearts_next_at||null}]:[] };
          }
          if (sql.includes('SELECT completed_lessons FROM user_progress')) {
            const p=progress.get(values[0]);
            return { rows:p?[{completed_lessons:p.completed_lessons}]:[] };
          }
          if (sql.includes('SELECT card_state, due_at, review_count FROM review_cards')) {
            const row=reviews.get(values[0]+':'+values[1]);
            return { rows:row?[{card_state:row.card_state,due_at:row.due_at,review_count:row.review_count}]:[] };
          }
          if (sql.includes('INSERT INTO review_cards')) {
            const key=values[0]+':'+values[1];
            const previous=reviews.get(key);
            const row={user_id:values[0],content_id:values[1],card_state:JSON.parse(values[2]),due_at:values[3],last_review_at:values[4],last_rating:values[5],review_count:previous?previous.review_count+1:1};
            reviews.set(key,row);
            return { rows:[{...row}] };
          }
          if (sql.includes('SELECT xp, streak, hearts, hearts_next_at, completed_lessons, last_activity_date')) {
            const p=progress.get(values[0]);
            return { rows:p?[{...p}]:[] };
          }
          if (sql.includes('SELECT CURRENT_DATE::text')) return { rows:[{today:'2026-01-02',yesterday:'2026-01-01'}] };
          if (sql.includes('UPDATE user_progress SET xp =')) {
            const p=progress.get(values[0]);
            Object.assign(p,{xp:values[1],streak:values[2],hearts:Math.min(5,p.hearts+1),hearts_next_at:p.hearts+1>=5?null:p.hearts_next_at,level:values[3],completed_lessons:JSON.parse(values[4]),last_activity_date:'2026-01-02',daily_mission_date:'2026-01-02',daily_lessons_completed:values[5],daily_xp_earned:values[6],daily_mission_claims:JSON.parse(values[7])});
            return { rows:[{...p}] };
          }
          throw new Error('Unexpected client query: ' + sql);
        },
        release() {}
      };
    }
  };
  pool.setHearts = (userId, hearts) => { const p=progress.get(userId); if (p) p.hearts=hearts; };
  return pool;
}

const config = { CORS_ORIGIN:'http://localhost:5173', JWT_SECRET:'test-secret-with-more-than-thirty-two-characters', NODE_ENV:'test' };

test('health endpoint checks database connectivity', async () => {
  const app = createApp({ pool: fakePool(), config });
  const response = await request(app).get('/api/health');
  assert.equal(response.status, 200);
  assert.equal(response.body.database, 'connected');
});

test('registration, duplicate protection, login and authenticated profile', async () => {
  const app = createApp({ pool: fakePool(), config });
  const payload = { email:'Test@Example.com', password:'StrongPass123' };
  const registered = await request(app).post('/api/auth/register').send(payload);
  assert.equal(registered.status, 201);
  assert.equal(registered.body.user.email, 'test@example.com');
  assert.ok(registered.body.accessToken);

  const duplicate = await request(app).post('/api/auth/register').send(payload);
  assert.equal(duplicate.status, 409);

  const login = await request(app).post('/api/auth/login').send(payload);
  assert.equal(login.status, 200);
  assert.ok(login.body.accessToken);

  const profile = await request(app).get('/api/me').set('Authorization', 'Bearer ' + login.body.accessToken);
  assert.equal(profile.status, 200);
  assert.equal(profile.body.progress.hearts, 5);
  assert.deepEqual(profile.body.progress.completed, []);

  const anonymous = await request(app).get('/api/me');
  assert.equal(anonymous.status, 401);
});

test('server awards lesson XP once and prevents duplicate reward', async () => {
  const app = createApp({ pool: fakePool(), config });
  const registered = await request(app).post('/api/auth/register').send({email:'learner@example.com',password:'StrongPass123'});
  const auth = { Authorization:'Bearer '+registered.body.accessToken };
  const first = await request(app).post('/api/me/lessons/focus/complete').set(auth).send({answers:['Одна приоритетная задача','Короткий временной блок']});
  assert.equal(first.status, 200);
  assert.equal(first.body.awardedXp, 25);
  assert.equal(first.body.progress.xp, 40);
  assert.equal(first.body.missionBonus, 15);
  assert.equal(first.body.progress.missions.find(m => m.id === 'daily_lesson').claimed, true);
  assert.deepEqual(first.body.progress.completed, ['focus']);

  const duplicate = await request(app).post('/api/me/lessons/focus/complete').set(auth).send({answers:['Одна приоритетная задача','Короткий временной блок']});
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.alreadyCompleted, true);
  assert.equal(duplicate.body.progress.xp, 40);

  const invalidAnswers = await request(app).post('/api/me/lessons/body/complete').set(auth).send({answers:['Неправильный ответ']});
  assert.equal(invalidAnswers.status, 422);
  const unknown = await request(app).post('/api/me/lessons/unknown/complete').set(auth);
  assert.equal(unknown.status, 404);
});

test('expanded learning catalog validates a new lesson and awards XP', async () => {
  const app = createApp({ pool: fakePool(), config });
  const registered = await request(app).post('/api/auth/register').send({email:'memory@example.com',password:'StrongPass123'});
  const auth = { Authorization:'Bearer '+registered.body.accessToken };
  const completed = await request(app).post('/api/me/lessons/memory/complete').set(auth).send({
    answers:['Повторять с интервалами','Могу ли объяснить её своими словами']
  });
  assert.equal(completed.status, 200);
  assert.equal(completed.body.awardedXp, 25);
  assert.deepEqual(completed.body.progress.completed, ['memory']);
});

test('incorrect answers reduce hearts on the server', async () => {
  const app = createApp({ pool: fakePool(), config });
  const registered = await request(app).post('/api/auth/register').send({email:'hearts@example.com',password:'StrongPass123'});
  const auth = { Authorization:'Bearer '+registered.body.accessToken };
  const response = await request(app).post('/api/me/answers/incorrect').set(auth);
  assert.equal(response.status, 200);
  assert.equal(response.body.progress.hearts, 4);
});

test('registration rejects weak passwords', async () => {
  const app = createApp({ pool: fakePool(), config });
  const response = await request(app).post('/api/auth/register').send({ email:'a@example.com', password:'weak' });
  assert.equal(response.status, 400);
});

test('lesson completion is blocked when no hearts remain', async () => {
  const pool = fakePool();
  const app = createApp({ pool, config });
  const registered = await request(app).post('/api/auth/register').send({email:'empty-hearts@example.com',password:'StrongPass123'});
  pool.setHearts(registered.body.user.id, 0);
  const auth = { Authorization:'Bearer '+registered.body.accessToken };
  const response = await request(app).post('/api/me/lessons/focus/complete').set(auth).send({answers:['Одна приоритетная задача','Короткий временной блок']});
  assert.equal(response.status, 423);
  assert.equal(response.body.error.code, 'HEARTS_EMPTY');
});


test('FSRS review API stores per-user card state and requires completed lessons', async () => {
  const app = createApp({ pool: fakePool(), config });
  const registered = await request(app).post('/api/auth/register').send({email:'review@example.com',password:'StrongPass123'});
  const auth = { Authorization:'Bearer '+registered.body.accessToken };

  const notCompleted = await request(app).post('/api/me/reviews/focus').set(auth).send({rating:'good'});
  assert.equal(notCompleted.status, 409);
  assert.equal(notCompleted.body.error.code, 'LESSON_NOT_COMPLETED');

  const completed = await request(app).post('/api/me/lessons/focus/complete').set(auth).send({
    answers:['Одна приоритетная задача','Короткий временной блок']
  });
  assert.equal(completed.status, 200);

  const initialQueue = await request(app).get('/api/me/reviews').set(auth);
  assert.equal(initialQueue.status, 200);
  assert.equal(initialQueue.body.reviews.length, 1);
  assert.equal(initialQueue.body.reviews[0].lessonId, 'focus');
  assert.equal(initialQueue.body.reviews[0].reviewCount, 0);

  const invalid = await request(app).post('/api/me/reviews/focus').set(auth).send({rating:'perfect'});
  assert.equal(invalid.status, 400);

  const reviewed = await request(app).post('/api/me/reviews/focus').set(auth).send({rating:'good'});
  assert.equal(reviewed.status, 200);
  assert.equal(reviewed.body.review.lessonId, 'focus');
  assert.equal(reviewed.body.review.rating, 'good');
  assert.equal(reviewed.body.review.reviewCount, 1);
  assert.ok(new Date(reviewed.body.review.dueAt).getTime() > Date.now());

  const tooEarly = await request(app).post('/api/me/reviews/focus').set(auth).send({rating:'easy'});
  assert.equal(tooEarly.status, 409);
  assert.equal(tooEarly.body.error.code, 'REVIEW_NOT_DUE');

  const due = await request(app).get('/api/me/reviews').set(auth);
  assert.equal(due.status, 200);
  assert.deepEqual(due.body.reviews, []);

  const unknown = await request(app).post('/api/me/reviews/unknown').set(auth).send({rating:'good'});
  assert.equal(unknown.status, 404);
});
