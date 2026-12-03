ALTER TABLE staff_users
  ADD COLUMN IF NOT EXISTS honorific VARCHAR(32),
  ADD COLUMN IF NOT EXISTS title_label VARCHAR(80);

CREATE TABLE IF NOT EXISTS parish_priests (
  id UUID PRIMARY KEY,
  honorific VARCHAR(32) NOT NULL DEFAULT 'Rev. Fr.',
  full_name VARCHAR(160) NOT NULL,
  clergy_role VARCHAR(40) NOT NULL CHECK (clergy_role IN ('PARISH_PRIEST', 'PAROCHIAL_VICAR', 'PARISH_ADMINISTRATOR', 'RESIDENT_PRIEST', 'GUEST_PRIEST')),
  assignment_status VARCHAR(16) NOT NULL DEFAULT 'CURRENT' CHECK (assignment_status IN ('CURRENT', 'PAST')),
  term_start VARCHAR(32) NOT NULL,
  term_end VARCHAR(32),
  ordination_year SMALLINT,
  portrait_url VARCHAR(255),
  bio TEXT,
  motto VARCHAR(200),
  sort_order INTEGER NOT NULL DEFAULT 0,
  staff_user_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  origin_node node_origin NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_parish_priests_status_order
  ON parish_priests (assignment_status, sort_order ASC, term_start DESC);
