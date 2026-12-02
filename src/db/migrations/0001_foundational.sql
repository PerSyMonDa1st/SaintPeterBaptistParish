CREATE TABLE IF NOT EXISTS ministries (
  id UUID PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  category VARCHAR(32) NOT NULL CHECK (category IN ('LITURGICAL', 'SOCIAL_ACTION', 'YOUTH', 'FORMATION', 'FINANCE_ADMIN')),
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  origin_node node_origin NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS facilities (
  id UUID PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  capacity INTEGER,
  suggested_fee_centavos BIGINT NOT NULL DEFAULT 0 CHECK (suggested_fee_centavos >= 0),
  is_public_bookable BOOLEAN NOT NULL DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  origin_node node_origin NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS staff_users (
  id UUID PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  full_name VARCHAR(160) NOT NULL,
  password_hash TEXT NOT NULL,
  role staff_role NOT NULL,
  ministry_id UUID REFERENCES ministries(id),
  is_active BOOLEAN NOT NULL DEFAULT true,
  origin_node node_origin NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS staff_sessions (
  id VARCHAR(128) PRIMARY KEY,
  staff_user_id UUID NOT NULL REFERENCES staff_users(id),
  expires_at TIMESTAMPTZ NOT NULL,
  ip_address VARCHAR(64),
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_staff_sessions_user ON staff_sessions (staff_user_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY,
  actor_id UUID REFERENCES staff_users(id),
  actor_role VARCHAR(32) NOT NULL,
  origin_node node_origin NOT NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id UUID NOT NULL,
  before_state JSONB,
  after_state JSONB,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs (entity_type, entity_id);

DROP TRIGGER IF EXISTS trg_audit_logs_prevent_delete ON audit_logs;
CREATE TRIGGER trg_audit_logs_prevent_delete
  BEFORE DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_delete();

CREATE TABLE IF NOT EXISTS sync_outbox (
  seq_id BIGSERIAL PRIMARY KEY,
  event_id UUID NOT NULL UNIQUE,
  origin_node node_origin NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id UUID NOT NULL,
  operation VARCHAR(32) NOT NULL CHECK (operation IN ('UPSERT', 'APPEND', 'STATE_TRANSITION')),
  schema_version INTEGER NOT NULL DEFAULT 1,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sync_outbox_entity ON sync_outbox (entity_type, entity_id);

DROP TRIGGER IF EXISTS trg_sync_outbox_prevent_delete ON sync_outbox;
CREATE TRIGGER trg_sync_outbox_prevent_delete
  BEFORE DELETE ON sync_outbox
  FOR EACH ROW EXECUTE FUNCTION prevent_delete();

CREATE TABLE IF NOT EXISTS sync_inbox_applied (
  event_id UUID PRIMARY KEY,
  origin_node node_origin NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sync_checkpoints (
  peer_id VARCHAR(64) PRIMARY KEY,
  last_pushed_seq_id BIGINT NOT NULL DEFAULT 0,
  last_pulled_seq_id BIGINT NOT NULL DEFAULT 0,
  last_synced_at TIMESTAMPTZ,
  last_error TEXT
);

CREATE TABLE IF NOT EXISTS sync_conflicts (
  id UUID PRIMARY KEY,
  entity_type VARCHAR(64) NOT NULL,
  entity_id UUID NOT NULL,
  local_snapshot JSONB NOT NULL,
  remote_snapshot JSONB NOT NULL,
  resolution_rule VARCHAR(64) NOT NULL,
  resolved_by UUID REFERENCES staff_users(id),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS document_attachments (
  id UUID PRIMARY KEY,
  owner_entity_type VARCHAR(64) NOT NULL CHECK (owner_entity_type IN ('SACRAMENTAL_REQUEST', 'DONATION_PROOF', 'EXPENSE_VOUCHER')),
  owner_entity_id UUID NOT NULL,
  document_label VARCHAR(80) NOT NULL,
  sensitivity VARCHAR(16) NOT NULL CHECK (sensitivity IN ('CONFIDENTIAL', 'STANDARD')),
  storage_key TEXT NOT NULL UNIQUE,
  original_filename VARCHAR(255) NOT NULL,
  mime_type VARCHAR(80) NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  sha256_hex CHAR(64) NOT NULL,
  wrapped_dek TEXT,
  encryption_iv TEXT,
  encryption_tag TEXT,
  local_synced_at TIMESTAMPTZ,
  cloud_synced_at TIMESTAMPTZ,
  origin_node node_origin NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_document_attachments_owner ON document_attachments (owner_entity_type, owner_entity_id);

CREATE TABLE IF NOT EXISTS notification_outbox (
  id UUID PRIMARY KEY,
  dedupe_key VARCHAR(160) NOT NULL UNIQUE,
  channel VARCHAR(16) NOT NULL DEFAULT 'EMAIL' CHECK (channel IN ('EMAIL', 'SMS')),
  recipient VARCHAR(255) NOT NULL,
  template_name VARCHAR(64) NOT NULL,
  template_vars JSONB NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SENDING', 'SENT', 'FAILED_PERMANENT')),
  attempt_count SMALLINT NOT NULL DEFAULT 0,
  provider_message_id VARCHAR(160),
  last_error TEXT,
  sent_at TIMESTAMPTZ,
  origin_node node_origin NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notification_outbox_pending ON notification_outbox (status, created_at);
