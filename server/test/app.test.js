import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';

function fakePool() {
  const users = new Map();
  const progress = new Map();
  const pool = {
    async query(sql, values = []) {
      if (sql === 'SELECT 1') return { rows: [{ '?column?': 1 }] };
      if (sql.includes('FROM users WHERE email')) return { rows: [...users.values()].filter(u => u.email === values[0]) };
      if (sql.includes('FROM users u JOIN user_progress')) {
        const u = users.get(values[0]); const p = progress.get(values[0]);
        return { rows: u && p ? [{ id:u.id,email:u.email,created_at:u.created_at,...p }] : [] };
      }
      throw new Error('Unexpected pool query: ' + sql);
    },
    async connect() {
      let insertedUser;
      return {
        async query(sql, values = []) {
          if (['BEGIN','COMMIT','ROLLBACK'].includes(sql)) return { rows: [] };
          if (sql.includes('INSERT INTO users')) {
            if ([...users.values()].some(u => u.email === values[0])) {
              const error = new Error('duplicate'); error.code = '23505'; throw error;
            }
            insertedUser = { id: crypto.randomUUID(), email: values[0], password_hash: values[1], created_at: new Date().toISOString() };
            users.set(insertedUser.id, insertedUser);
            return { rows: [insertedUser] };
          }
          if (sql.includes('INSERT INTO user_progress')) {
            progress.set(values[0], { xp:0, streak:0, hearts:5, level:1 });
            return { rows: [] };
          }
          throw new Error('Unexpected client query: ' + sql);
        },
        release() {}
      };
    }
  };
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

  const anonymous = await request(app).get('/api/me');
  assert.equal(anonymous.status, 401);
});

test('registration rejects weak passwords', async () => {
  const app = createApp({ pool: fakePool(), config });
  const response = await request(app).post('/api/auth/register').send({ email:'a@example.com', password:'weak' });
  assert.equal(response.status, 400);
});
