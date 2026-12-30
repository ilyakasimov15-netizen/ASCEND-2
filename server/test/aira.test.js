import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAiraRecommendation } from '../src/aira.js';

test('AIRA recommends rest when hearts are empty', () => {
  assert.equal(buildAiraRecommendation({ hearts: 0 }).kind, 'rest');
});

test('AIRA prioritizes a due review over a new lesson', () => {
  const result = buildAiraRecommendation({ hearts: 3, dueReviews: [{ lessonId: 'memory' }] });
  assert.equal(result.kind, 'review');
  assert.equal(result.action, 'memory');
});

test('AIRA selects the first incomplete lesson', () => {
  const result = buildAiraRecommendation({ completedLessons: ['focus', 'body'] });
  assert.equal(result.kind, 'lesson');
  assert.equal(result.action, 'memory');
});

test('AIRA ignores unknown review cards and completes the current path', () => {
  const result = buildAiraRecommendation({ completedLessons: ['focus','body','memory','habits','career','recovery'], dueReviews: [{ lessonId: 'unknown' }] });
  assert.equal(result.kind, 'mastery');
  assert.equal(result.action, null);
});
