CREATE TABLE IF NOT EXISTS league_memberships (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  season_start DATE NOT NULL,
  division_no SMALLINT NOT NULL CHECK (division_no BETWEEN 1 AND 1000),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, season_start),
  UNIQUE (season_start, division_no, user_id)
);

CREATE TABLE IF NOT EXISTS league_score_events (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  season_start DATE NOT NULL,
  event_key TEXT NOT NULL,
  xp INTEGER NOT NULL CHECK (xp > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, season_start, event_key)
);

CREATE INDEX IF NOT EXISTS league_memberships_division_idx
  ON league_memberships (season_start, division_no, joined_at);

CREATE INDEX IF NOT EXISTS league_score_events_season_idx
  ON league_score_events (season_start, user_id);
