CREATE TABLE IF NOT EXISTS facility_reservations (
  id UUID PRIMARY KEY,
  tracking_code VARCHAR(32) NOT NULL UNIQUE,
  facility_id UUID NOT NULL REFERENCES facilities(id),
  ministry_id UUID REFERENCES ministries(id),
  requester_name VARCHAR(160) NOT NULL,
  requester_email VARCHAR(255),
  requester_phone VARCHAR(40) NOT NULL,
  purpose TEXT NOT NULL,
  requested_slot TSTZRANGE NOT NULL,
  confirmed_slot TSTZRANGE,
  status VARCHAR(24) NOT NULL CHECK (status IN ('PENDING_APPROVAL', 'APPROVED', 'COMPLETED', 'DECLINED', 'CANCELLED')),
  official_receipt_id UUID REFERENCES official_receipts(id),
  reviewed_by UUID REFERENCES staff_users(id),
  version INTEGER NOT NULL DEFAULT 1,
  origin_node node_origin NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE facility_reservations
  DROP CONSTRAINT IF EXISTS excl_facility_slot,
  ADD CONSTRAINT excl_facility_slot
    EXCLUDE USING gist (facility_id WITH =, confirmed_slot WITH &&)
    WHERE (status IN ('APPROVED', 'COMPLETED') AND confirmed_slot IS NOT NULL);

CREATE TABLE IF NOT EXISTS parish_events (
  id UUID PRIMARY KEY,
  title VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  facility_id UUID REFERENCES facilities(id),
  ministry_id UUID REFERENCES ministries(id),
  is_public BOOLEAN NOT NULL DEFAULT true,
  published_by UUID NOT NULL REFERENCES staff_users(id),
  origin_node node_origin NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS families (
  id UUID PRIMARY KEY,
  family_name VARCHAR(160) NOT NULL,
  address TEXT,
  barangay_zone VARCHAR(80),
  primary_phone VARCHAR(40),
  primary_email VARCHAR(255),
  notes TEXT,
  origin_node node_origin NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS parishioners (
  id UUID PRIMARY KEY,
  family_id UUID REFERENCES families(id),
  first_name VARCHAR(80) NOT NULL,
  middle_name VARCHAR(80),
  last_name VARCHAR(80) NOT NULL,
  birth_date DATE,
  email VARCHAR(255),
  phone VARCHAR(40),
  household_role VARCHAR(40),
  is_active BOOLEAN NOT NULL DEFAULT true,
  origin_node node_origin NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ministry_memberships (
  id UUID PRIMARY KEY,
  ministry_id UUID NOT NULL REFERENCES ministries(id),
  parishioner_id UUID NOT NULL REFERENCES parishioners(id),
  role_title VARCHAR(80),
  joined_date DATE,
  status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  origin_node node_origin NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_ministry_parishioner UNIQUE (ministry_id, parishioner_id)
);

-- Attach deferred cross-story FKs per data-model.md Phased Migration FK Note
ALTER TABLE pledges
  DROP CONSTRAINT IF EXISTS fk_pledges_parishioner,
  ADD CONSTRAINT fk_pledges_parishioner FOREIGN KEY (parishioner_id) REFERENCES parishioners(id);

ALTER TABLE donations
  DROP CONSTRAINT IF EXISTS fk_donations_parishioner,
  ADD CONSTRAINT fk_donations_parishioner FOREIGN KEY (parishioner_id) REFERENCES parishioners(id);

ALTER TABLE sacramental_registers
  DROP CONSTRAINT IF EXISTS fk_sacramental_registers_parishioner,
  ADD CONSTRAINT fk_sacramental_registers_parishioner FOREIGN KEY (parishioner_id) REFERENCES parishioners(id);
