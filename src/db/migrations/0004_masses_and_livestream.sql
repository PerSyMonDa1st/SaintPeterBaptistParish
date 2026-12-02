CREATE TABLE IF NOT EXISTS mass_schedules (
  id UUID PRIMARY KEY,
  title VARCHAR(120) NOT NULL,
  day_of_week SMALLINT CHECK (day_of_week BETWEEN 0 AND 6),
  special_date DATE,
  start_time_pht TIME NOT NULL,
  language VARCHAR(40) NOT NULL DEFAULT 'Tagalog',
  is_livestreamed BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  origin_node node_origin NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE mass_offertory_counts
  DROP CONSTRAINT IF EXISTS fk_mass_offertory_schedule,
  ADD CONSTRAINT fk_mass_offertory_schedule
    FOREIGN KEY (mass_schedule_id) REFERENCES mass_schedules(id);

CREATE TABLE IF NOT EXISTS mass_intentions (
  id UUID PRIMARY KEY,
  tracking_code VARCHAR(32) NOT NULL UNIQUE,
  mass_schedule_id UUID REFERENCES mass_schedules(id),
  target_mass_date DATE NOT NULL,
  target_mass_time TIME NOT NULL,
  intention_type VARCHAR(24) NOT NULL CHECK (intention_type IN ('THANKSGIVING', 'SOUL', 'PETITION', 'HEALING', 'BIRTHDAY', 'ANNIVERSARY')),
  offered_for TEXT NOT NULL,
  requested_by_name VARCHAR(160) NOT NULL,
  requested_by_email VARCHAR(255),
  stipend_centavos BIGINT NOT NULL DEFAULT 0 CHECK (stipend_centavos >= 0),
  donation_id UUID REFERENCES donations(id),
  status VARCHAR(24) NOT NULL CHECK (status IN ('PENDING_APPROVAL', 'CONFIRMED', 'OFFERED', 'CANCELLED')),
  approved_by UUID REFERENCES staff_users(id),
  origin_node node_origin NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mass_intentions_date ON mass_intentions (target_mass_date, target_mass_time);

CREATE TABLE IF NOT EXISTS livestream_sessions (
  id UUID PRIMARY KEY,
  title VARCHAR(160) NOT NULL,
  platform VARCHAR(16) NOT NULL CHECK (platform IN ('YOUTUBE', 'FACEBOOK')),
  source_url TEXT NOT NULL,
  embed_url TEXT NOT NULL,
  mass_schedule_id UUID REFERENCES mass_schedules(id),
  scheduled_start_at TIMESTAMPTZ NOT NULL,
  status VARCHAR(16) NOT NULL CHECK (status IN ('SCHEDULED', 'LIVE', 'ARCHIVED')),
  celebrant_name VARCHAR(160),
  published_by UUID NOT NULL REFERENCES staff_users(id),
  origin_node node_origin NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_livestream_status ON livestream_sessions (status, scheduled_start_at DESC);
