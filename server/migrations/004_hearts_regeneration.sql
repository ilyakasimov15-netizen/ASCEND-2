ALTER TABLE user_progress
  ADD COLUMN IF NOT EXISTS hearts_next_at TIMESTAMPTZ;

ALTER TABLE user_progress
  ADD CONSTRAINT user_progress_hearts_next_at_check
  CHECK (hearts_next_at IS NULL OR hearts < 5) NOT VALID;
