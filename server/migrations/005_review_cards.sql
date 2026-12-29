CREATE TABLE IF NOT EXISTS review_cards (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content_id TEXT NOT NULL,
  card_state JSONB NOT NULL,
  due_at TIMESTAMPTZ NOT NULL,
  last_review_at TIMESTAMPTZ NOT NULL,
  last_rating TEXT NOT NULL CHECK (last_rating IN ('again', 'hard', 'good', 'easy')),
  review_count INTEGER NOT NULL DEFAULT 1 CHECK (review_count > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, content_id)
);

CREATE INDEX IF NOT EXISTS review_cards_due_idx
  ON review_cards (user_id, due_at ASC);
