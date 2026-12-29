ALTER TABLE league_memberships
  ADD COLUMN IF NOT EXISTS tier_no SMALLINT NOT NULL DEFAULT 1;

ALTER TABLE league_memberships
  DROP CONSTRAINT IF EXISTS league_memberships_division_no_check;

ALTER TABLE league_memberships
  ADD CONSTRAINT league_memberships_division_no_check
  CHECK (division_no BETWEEN 1 AND 10000);

ALTER TABLE league_memberships
  ADD CONSTRAINT league_memberships_tier_no_check
  CHECK (tier_no BETWEEN 1 AND 4);

CREATE INDEX IF NOT EXISTS league_memberships_tier_division_idx
  ON league_memberships (season_start, tier_no, division_no, joined_at);

ALTER TABLE league_memberships
  ADD COLUMN IF NOT EXISTS tier_change SMALLINT NOT NULL DEFAULT 0;

ALTER TABLE league_memberships
  ADD CONSTRAINT league_memberships_tier_change_check
  CHECK (tier_change BETWEEN -1 AND 1);
