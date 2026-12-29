import test from 'node:test';
import assert from 'node:assert/strict';
import { createReviewCard, scheduleReview, serializeReviewCard } from '../src/review-scheduler.js';

test('creates a new FSRS card without changing the existing lesson progress model', () => {
  const now = new Date('2026-12-29T12:00:00.000Z');
  const card = createReviewCard(now);

  assert.equal(card.reps, 0);
  assert.equal(card.due.toISOString(), now.toISOString());
});

test('schedules a successful review and returns serializable card state', () => {
  const now = new Date('2026-12-29T12:00:00.000Z');
  const card = createReviewCard(now);
  const result = scheduleReview(card, 'good', now);

  assert.ok(result.card.reps > card.reps);
  assert.ok(result.card.due instanceof Date);
  assert.ok(result.card.due.getTime() > now.getTime());
  assert.equal(result.log.rating, 3);

  const serialized = serializeReviewCard(result.card);
  assert.equal(typeof serialized.due, 'string');
  assert.equal(new Date(serialized.due).toISOString(), serialized.due);
});

test('rejects unknown review ratings', () => {
  assert.throws(() => scheduleReview(createReviewCard(), 'perfect'), {
    name: 'RangeError'
  });
});

test('restores date fields from a JSON-compatible stored card', () => {
  const now = new Date('2026-12-29T12:00:00.000Z');
  const first = scheduleReview(createReviewCard(now), 'good', now);
  const restored = JSON.parse(JSON.stringify(serializeReviewCard(first.card)));
  const next = scheduleReview(restored, 'hard', new Date('2026-12-30T12:00:00.000Z'));

  assert.ok(next.card.reps > first.card.reps);
  assert.ok(next.card.due instanceof Date);
});
