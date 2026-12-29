import test from 'node:test';
import assert from 'node:assert/strict';
import { registerSchema, loginSchema, signAccessToken, verifyAccessToken } from '../src/security.js';

test('registration normalizes email and enforces password policy', () => {
  const result = registerSchema.safeParse({ email: '  USER@Example.com ', password: 'StrongPass123' });
  assert.equal(result.success, true);
  assert.equal(result.data.email, 'user@example.com');
  assert.equal(registerSchema.safeParse({ email: 'bad', password: 'weak' }).success, false);
});

test('login accepts normalized email and rejects malformed input', () => {
  assert.equal(loginSchema.safeParse({ email: 'A@b.com', password: 'x' }).success, true);
  assert.equal(loginSchema.safeParse({ email: 'not-an-email', password: '' }).success, false);
});

test('access tokens are signed and verified for ASCEND 2 audience', () => {
  const secret = 'test-secret-with-more-than-thirty-two-characters';
  const token = signAccessToken({ id: 'user-123', email: 'user@example.com' }, secret);
  const claims = verifyAccessToken(token, secret);
  assert.equal(claims.sub, 'user-123');
  assert.equal(claims.email, 'user@example.com');
  assert.throws(() => verifyAccessToken(token, 'wrong-secret-with-more-than-thirty-two'));
});
