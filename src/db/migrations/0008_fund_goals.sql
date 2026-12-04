ALTER TABLE funds
  ADD COLUMN IF NOT EXISTS goal_centavos BIGINT CHECK (goal_centavos IS NULL OR goal_centavos > 0);
