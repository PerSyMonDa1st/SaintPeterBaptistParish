CREATE TABLE IF NOT EXISTS sacramental_requests (
  id UUID PRIMARY KEY,
  tracking_code VARCHAR(32) NOT NULL UNIQUE,
  request_kind VARCHAR(24) NOT NULL CHECK (request_kind IN ('BOOKING', 'CERTIFICATE_COPY')),
  sacrament_type VARCHAR(24) NOT NULL CHECK (sacrament_type IN ('BAPTISM', 'MARRIAGE', 'CONFIRMATION', 'FUNERAL', 'ANOINTING')),
  status VARCHAR(32) NOT NULL CHECK (status IN ('PENDING_APPROVAL', 'MISSING_REQUIREMENTS', 'APPROVED', 'COMPLETED', 'DECLINED', 'CANCELLED')),
  applicant_name VARCHAR(160) NOT NULL,
  applicant_email VARCHAR(255),
  applicant_phone VARCHAR(40) NOT NULL,
  subject_details JSONB NOT NULL,
  preferred_slot TSTZRANGE,
  confirmed_slot TSTZRANGE,
  venue_id UUID REFERENCES facilities(id),
  celebrant_id UUID REFERENCES staff_users(id),
  stipend_centavos BIGINT NOT NULL DEFAULT 0 CHECK (stipend_centavos >= 0),
  official_receipt_id UUID REFERENCES official_receipts(id),
  staff_notes TEXT,
  public_status_note TEXT,
  reviewed_by UUID REFERENCES staff_users(id),
  reviewed_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1,
  origin_node node_origin NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE sacramental_requests
  DROP CONSTRAINT IF EXISTS excl_sacrament_venue_slot,
  ADD CONSTRAINT excl_sacrament_venue_slot
    EXCLUDE USING gist (venue_id WITH =, confirmed_slot WITH &&)
    WHERE (status IN ('APPROVED', 'COMPLETED') AND venue_id IS NOT NULL AND confirmed_slot IS NOT NULL);

ALTER TABLE sacramental_requests
  DROP CONSTRAINT IF EXISTS excl_sacrament_celebrant_slot,
  ADD CONSTRAINT excl_sacrament_celebrant_slot
    EXCLUDE USING gist (celebrant_id WITH =, confirmed_slot WITH &&)
    WHERE (status IN ('APPROVED', 'COMPLETED') AND celebrant_id IS NOT NULL AND confirmed_slot IS NOT NULL);

CREATE TABLE IF NOT EXISTS sacramental_registers (
  id UUID PRIMARY KEY,
  sacrament_type VARCHAR(24) NOT NULL CHECK (sacrament_type IN ('BAPTISM', 'MARRIAGE', 'CONFIRMATION', 'FUNERAL', 'ANOINTING')),
  book_number VARCHAR(32) NOT NULL,
  page_number VARCHAR(32) NOT NULL,
  line_number VARCHAR(32) NOT NULL,
  sacrament_date DATE NOT NULL,
  subject_full_name VARCHAR(200) NOT NULL,
  secondary_full_name VARCHAR(200),
  celebrant_name VARCHAR(160) NOT NULL,
  canonical_data JSONB NOT NULL,
  request_id UUID REFERENCES sacramental_requests(id),
  parishioner_id UUID,
  recorded_by UUID NOT NULL REFERENCES staff_users(id),
  origin_node node_origin NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_sacramental_register_coords UNIQUE (sacrament_type, book_number, page_number, line_number)
);

CREATE INDEX IF NOT EXISTS idx_sacramental_registers_subject ON sacramental_registers (subject_full_name);

CREATE TABLE IF NOT EXISTS sacramental_certificates (
  id UUID PRIMARY KEY,
  certificate_number VARCHAR(40) NOT NULL UNIQUE,
  verification_token VARCHAR(96) NOT NULL UNIQUE,
  register_id UUID NOT NULL REFERENCES sacramental_registers(id),
  purpose VARCHAR(160) NOT NULL,
  issued_by UUID NOT NULL REFERENCES staff_users(id),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status VARCHAR(16) NOT NULL DEFAULT 'VALID' CHECK (status IN ('VALID', 'REVOKED')),
  revoked_by UUID REFERENCES staff_users(id),
  revoked_reason TEXT,
  revoked_at TIMESTAMPTZ,
  origin_node node_origin NOT NULL
);

DROP TRIGGER IF EXISTS trg_sacramental_certificates_prevent_delete ON sacramental_certificates;
CREATE TRIGGER trg_sacramental_certificates_prevent_delete
  BEFORE DELETE ON sacramental_certificates
  FOR EACH ROW EXECUTE FUNCTION prevent_delete();
