CREATE TABLE IF NOT EXISTS funds (
  id UUID PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  is_public_giving_enabled BOOLEAN NOT NULL DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  origin_node node_origin NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pledges (
  id UUID PRIMARY KEY,
  tracking_code VARCHAR(32) NOT NULL UNIQUE,
  parishioner_id UUID,
  donor_name VARCHAR(160) NOT NULL,
  donor_email VARCHAR(255),
  donor_phone VARCHAR(40),
  fund_id UUID NOT NULL REFERENCES funds(id),
  amount_centavos BIGINT NOT NULL CHECK (amount_centavos > 0),
  frequency VARCHAR(24) NOT NULL CHECK (frequency IN ('WEEKLY', 'MONTHLY', 'QUARTERLY', 'ANNUAL')),
  status VARCHAR(24) NOT NULL CHECK (status IN ('ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED')),
  start_date DATE NOT NULL,
  end_date DATE,
  origin_node node_origin NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS donations (
  id UUID PRIMARY KEY,
  tracking_code VARCHAR(32) NOT NULL UNIQUE,
  fund_id UUID NOT NULL REFERENCES funds(id),
  pledge_id UUID REFERENCES pledges(id),
  parishioner_id UUID,
  donor_name VARCHAR(160) NOT NULL,
  donor_email VARCHAR(255),
  donor_phone VARCHAR(40),
  is_anonymous BOOLEAN NOT NULL DEFAULT false,
  amount_centavos BIGINT NOT NULL CHECK (amount_centavos > 0),
  channel VARCHAR(32) NOT NULL CHECK (channel IN (
    'WALK_IN_CASH', 'PAYMONGO_GCASH', 'PAYMONGO_MAYA', 'PAYMONGO_QRPH', 'PAYMONGO_CARD', 'XENDIT', 'MANUAL_BANK_TRANSFER'
  )),
  status VARCHAR(32) NOT NULL CHECK (status IN (
    'PENDING_PAYMENT', 'PENDING_VERIFICATION', 'CONFIRMED', 'REJECTED', 'FAILED', 'VOIDED'
  )),
  external_payment_ref VARCHAR(128),
  proof_attachment_id UUID REFERENCES document_attachments(id),
  verified_by UUID REFERENCES staff_users(id),
  verified_at TIMESTAMPTZ,
  notes TEXT,
  origin_node node_origin NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_donations_status ON donations (status, created_at DESC);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id UUID PRIMARY KEY,
  provider VARCHAR(32) NOT NULL,
  provider_event_id VARCHAR(128) NOT NULL,
  event_type VARCHAR(80) NOT NULL,
  payload JSONB NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_webhook_provider_event UNIQUE (provider, provider_event_id)
);

DROP TRIGGER IF EXISTS trg_payment_webhook_events_prevent_delete ON payment_webhook_events;
CREATE TRIGGER trg_payment_webhook_events_prevent_delete
  BEFORE DELETE ON payment_webhook_events
  FOR EACH ROW EXECUTE FUNCTION prevent_delete();

CREATE TABLE IF NOT EXISTS mass_offertory_counts (
  id UUID PRIMARY KEY,
  mass_schedule_id UUID,
  mass_date DATE NOT NULL,
  mass_time_label VARCHAR(40) NOT NULL,
  fund_id UUID NOT NULL REFERENCES funds(id),
  denominations JSONB NOT NULL,
  total_centavos BIGINT NOT NULL CHECK (total_centavos >= 0),
  counted_by UUID NOT NULL REFERENCES staff_users(id),
  witness_name VARCHAR(160) NOT NULL,
  deposit_reference VARCHAR(128),
  status VARCHAR(24) NOT NULL DEFAULT 'RECORDED' CHECK (status IN ('RECORDED', 'DEPOSITED', 'VOIDED')),
  origin_node node_origin NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_mass_offertory_counts_prevent_delete ON mass_offertory_counts;
CREATE TRIGGER trg_mass_offertory_counts_prevent_delete
  BEFORE DELETE ON mass_offertory_counts
  FOR EACH ROW EXECUTE FUNCTION prevent_delete();

CREATE TABLE IF NOT EXISTS document_sequences (
  sequence_type VARCHAR(16) NOT NULL CHECK (sequence_type IN ('OR', 'CERT')),
  origin_node node_origin NOT NULL,
  fiscal_year SMALLINT NOT NULL,
  last_number INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (sequence_type, origin_node, fiscal_year)
);

CREATE TABLE IF NOT EXISTS official_receipts (
  id UUID PRIMARY KEY,
  or_number VARCHAR(32) NOT NULL UNIQUE,
  origin_node node_origin NOT NULL,
  verification_token VARCHAR(96) NOT NULL UNIQUE,
  source_type VARCHAR(32) NOT NULL CHECK (source_type IN (
    'DONATION', 'MASS_INTENTION', 'SACRAMENT_FEE', 'FACILITY_FEE', 'CERTIFICATE_FEE'
  )),
  source_id UUID NOT NULL,
  fund_id UUID NOT NULL REFERENCES funds(id),
  payer_name VARCHAR(160) NOT NULL,
  amount_centavos BIGINT NOT NULL CHECK (amount_centavos > 0),
  payment_method VARCHAR(32) NOT NULL CHECK (payment_method IN (
    'CASH', 'GCASH', 'MAYA', 'QRPH', 'CARD', 'BANK_TRANSFER'
  )),
  issued_by UUID REFERENCES staff_users(id),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status VARCHAR(16) NOT NULL DEFAULT 'ISSUED' CHECK (status IN ('ISSUED', 'VOIDED'))
);

CREATE INDEX IF NOT EXISTS idx_official_receipts_source ON official_receipts (source_type, source_id);

DROP TRIGGER IF EXISTS trg_official_receipts_prevent_delete ON official_receipts;
CREATE TRIGGER trg_official_receipts_prevent_delete
  BEFORE DELETE ON official_receipts
  FOR EACH ROW EXECUTE FUNCTION prevent_delete();

CREATE TABLE IF NOT EXISTS receipt_voids (
  id UUID PRIMARY KEY,
  official_receipt_id UUID NOT NULL UNIQUE REFERENCES official_receipts(id),
  voided_by UUID NOT NULL REFERENCES staff_users(id),
  reason TEXT NOT NULL CHECK (length(trim(reason)) >= 5),
  origin_node node_origin NOT NULL,
  voided_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_receipt_voids_prevent_delete ON receipt_voids;
CREATE TRIGGER trg_receipt_voids_prevent_delete
  BEFORE DELETE ON receipt_voids
  FOR EACH ROW EXECUTE FUNCTION prevent_delete();

CREATE TABLE IF NOT EXISTS ledger_entries (
  id UUID PRIMARY KEY,
  entry_date DATE NOT NULL,
  entry_type VARCHAR(24) NOT NULL CHECK (entry_type IN ('INCOME', 'EXPENSE', 'VOID_REVERSAL', 'ADJUSTMENT')),
  category VARCHAR(48) NOT NULL,
  fund_id UUID NOT NULL REFERENCES funds(id),
  payment_channel VARCHAR(32) NOT NULL,
  amount_centavos BIGINT NOT NULL,
  reference_type VARCHAR(32),
  reference_id UUID,
  description TEXT NOT NULL,
  recorded_by UUID REFERENCES staff_users(id),
  origin_node node_origin NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ledger_entries_date_fund ON ledger_entries (entry_date, fund_id);

DROP TRIGGER IF EXISTS trg_ledger_entries_prevent_delete ON ledger_entries;
CREATE TRIGGER trg_ledger_entries_prevent_delete
  BEFORE DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION prevent_delete();
