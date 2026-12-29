ALTER TABLE user_progress
  ADD COLUMN IF NOT EXISTS daily_mission_date DATE,
  ADD COLUMN IF NOT EXISTS daily_lessons_completed INTEGER NOT NULL DEFAULT 0 CHECK (daily_lessons_completed >= 0),
  ADD COLUMN IF NOT EXISTS daily_xp_earned INTEGER NOT NULL DEFAULT 0 CHECK (daily_xp_earned >= 0),
  ADD COLUMN IF NOT EXISTS daily_mission_claims JSONB NOT NULL DEFAULT '[]'::jsonb;
