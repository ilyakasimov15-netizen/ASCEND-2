import { createEmptyCard, fsrs, Rating } from 'ts-fsrs';

const ratingByName = Object.freeze({
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy
});

const scheduler = fsrs();

function restoreCard(card) {
  if (!card || typeof card !== 'object') {
    throw new TypeError('Review card must be an object');
  }

  return {
    ...card,
    due: new Date(card.due),
    last_review: card.last_review ? new Date(card.last_review) : undefined
  };
}

export function createReviewCard(now = new Date()) {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new TypeError('Review date must be a valid Date');
  }

  return createEmptyCard(now);
}

export function scheduleReview(card, rating, now = new Date()) {
  const grade = ratingByName[rating];
  if (grade === undefined) {
    throw new RangeError('Rating must be one of: again, hard, good, easy');
  }
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new TypeError('Review date must be a valid Date');
  }

  const result = scheduler.next(restoreCard(card), now, grade);
  return {
    card: result.card,
    log: result.log
  };
}

export function serializeReviewCard(card) {
  const restored = restoreCard(card);
  return {
    ...restored,
    due: restored.due.toISOString(),
    last_review: restored.last_review?.toISOString() ?? null
  };
}
