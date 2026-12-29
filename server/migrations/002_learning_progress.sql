ALTER TABLE user_progress
  ADD COLUMN IF NOT EXISTS completed_lessons JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS last_activity_date DATE;

CREATE INDEX IF NOT EXISTS user_progress_xp_idx ON user_progress(xp DESC);
