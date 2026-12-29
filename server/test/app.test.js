import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';

function fakePool() {
  const users = new Map();
  const progress = new Map();
  const reviews = new Map();
  const leagueMemberships = new Map();
  const leagueEvents = new Map();
  const previousStandings = new Map();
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
          if (sql.includes("date_trunc('week', CURRENT_TIMESTAMP AT TIME ZONE 'UTC')")) return { rows:[{season_start:'2026-12-28',previous_season_start:'2026-12-21',season_end:'2027-01-04'}] };
          if (sql.includes('pg_advisory_xact_lock')) return { rows:[] };
          if (sql.includes('SELECT division_no, tier_no, tier_change FROM league_memberships')) {
            const row=leagueMemberships.get(values[0]+':'+values[1]);
            return { rows:row?[{division_no:row.division_no,tier_no:row.tier_no,tier_change:row.tier_change||0}]:[] };
          }
          if (sql.includes('standings AS')) return { rows:previousStandings.has(values[1])?[previousStandings.get(values[1])]:[] };
          if (sql.includes('FROM generate_series(1, 10000)')) return { rows:[{division_no:1}] };
          if (sql.includes('INSERT INTO league_memberships')) {
            const key=values[0]+':'+values[1];
            if (!leagueMemberships.has(key)) leagueMemberships.set(key,{user_id:values[0],season_start:values[1],tier_no:values[2],division_no:values[3],tier_change:values[4]||0,joined_at:new Date().toISOString()});
            return { rows:[] };
          }
          if (sql.includes('FROM league_memberships members')) {
            const rows=[...leagueMemberships.values()].filter(m=>String(m.season_start).slice(0,10)===String(values[0]).slice(0,10)&&Number(m.tier_no)===Number(values[1])&&Number(m.division_no)===Number(values[2])).map(m=>{
              const xp=progress.get(m.user_id)?.league_xp||0;
              return {user_id:m.user_id,xp,joined_at:m.joined_at};
            }).sort((a,b)=>b.xp-a.xp||new Date(a.joined_at)-new Date(b.joined_at)).slice(0,30);
            return { rows };
          }
          if (sql.includes('INSERT INTO league_score_events')) {
            const key=values[0]+':2026-12-28:'+values[1];
            if (!leagueEvents.has(key)) leagueEvents.set(key,{user_id:values[0],season_start:'2026-12-28',event_key:values[1],xp:values[2]});
            return { rows:[] };
          }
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
            p.league_xp=(p.league_xp||0)+(values[6]-p.daily_xp_earned);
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
  pool.setPreviousStanding = (userId, standing) => previousStandings.set(userId, standing);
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

  const invalidAnswers = await request(app).post('/api/me/lessons/body/complete').set(auth).send({answers:['Неправильный ответ','Неверно']});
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


test('weekly league assigns private divisions and ranks server-awarded lesson XP', async () => {
  const pool = fakePool();
  const app = createApp({ pool, config });
  const first = await request(app).post('/api/auth/register').send({email:'league-one@example.com',password:'StrongPass123'});
  const second = await request(app).post('/api/auth/register').send({email:'league-two@example.com',password:'StrongPass123'});
  const authOne = { Authorization:'Bearer '+first.body.accessToken };
  const authTwo = { Authorization:'Bearer '+second.body.accessToken };

  const completed = await request(app).post('/api/me/lessons/focus/complete').set(authOne).send({
    answers:['Одна приоритетная задача','Короткий временной блок']
  });
  assert.equal(completed.status,200);

  const boardOne = await request(app).get('/api/me/league').set(authOne);
  const boardTwo = await request(app).get('/api/me/league').set(authTwo);
  assert.equal(boardOne.status,200);
  assert.equal(boardTwo.status,200);
  assert.equal(boardOne.body.division.number,1);
  assert.equal(boardOne.body.division.name,'Bronze');
  assert.equal(boardOne.body.division.tier,1);
  assert.equal(boardOne.body.division.change,0);
  assert.equal(boardTwo.body.division.number,1);
  assert.equal(boardTwo.body.leaderboard.length,2);
  assert.equal(boardOne.body.currentUser.rank,1);
  assert.equal(boardOne.body.currentUser.xp,25);
  assert.equal(boardTwo.body.currentUser.rank,2);
  assert.equal(boardTwo.body.currentUser.xp,0);
  assert.ok(!boardOne.body.leaderboard.some(member=>member.displayName.includes('@')));
});


test('weekly league promotes top finishers and relegates bottom finishers', async () => {
  const pool = fakePool();
  const app = createApp({ pool, config });
  const promoted = await request(app).post('/api/auth/register').send({email:'promoted@example.com',password:'StrongPass123'});
  const relegated = await request(app).post('/api/auth/register').send({email:'relegated@example.com',password:'StrongPass123'});
  pool.setPreviousStanding(promoted.body.user.id,{tier_no:1,rank:1,total:10});
  pool.setPreviousStanding(relegated.body.user.id,{tier_no:3,rank:10,total:10});

  const up = await request(app).get('/api/me/league').set({Authorization:'Bearer '+promoted.body.accessToken});
  const down = await request(app).get('/api/me/league').set({Authorization:'Bearer '+relegated.body.accessToken});

  assert.equal(up.status,200);
  assert.equal(up.body.division.name,'Silver');
  assert.equal(up.body.division.tier,2);
  assert.equal(up.body.division.change,1);
  assert.equal(down.status,200);
  assert.equal(down.body.division.name,'Silver');
  assert.equal(down.body.division.tier,2);
  assert.equal(down.body.division.change,-1);
});


test('server validates answers for new true-false, multi-select, order and fill exercises', async () => {
  const app = createApp({ pool: fakePool(), config });
  const cases = [
    {lesson:'body',email:'truefalse@example.com',answers:['Регулярность и восстановление','Верно']},
    {lesson:'habits',email:'multi@example.com',answers:['С маленького повторяемого действия','Вернуться к привычке при первой возможности',JSON.stringify(['Понятный сигнал','Маленький шаг','Стабильный контекст'])]},
    {lesson:'career',email:'order@example.com',answers:['Практика на реальной задаче','Выбрать одно улучшение и проверить его',JSON.stringify(['План','Практика','Обратная связь','Корректировка'])]},
    {lesson:'recovery',email:'fill@example.com',answers:['Чередовать нагрузку и отдых','Снизить нагрузку и восстановиться','активное воспроизведение']}
  ];
  for (const item of cases) {
    const registered = await request(app).post('/api/auth/register').send({email:item.email,password:'StrongPass123'});
    const response = await request(app).post('/api/me/lessons/'+item.lesson+'/complete')
      .set({Authorization:'Bearer '+registered.body.accessToken}).send({answers:item.answers});
    assert.equal(response.status,200,item.lesson+' should accept the correct encoded answers');
  }
});
