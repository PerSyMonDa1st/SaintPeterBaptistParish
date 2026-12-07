ALTER TABLE donations
  ADD COLUMN IF NOT EXISTS base_amount_centavos BIGINT,
  ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(64),
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;

ALTER TABLE donations
  DROP CONSTRAINT IF EXISTS donations_channel_check,
  ADD CONSTRAINT donations_channel_check CHECK (channel IN (
    'WALK_IN_CASH',
    'PAYMONGO_GCASH',
    'PAYMONGO_MAYA',
    'PAYMONGO_QRPH',
    'PAYMONGO_CARD',
    'XENDIT',
    'MANUAL_BANK_TRANSFER',
    'MARIBANK_QRPH'
  ));

ALTER TABLE donations
  DROP CONSTRAINT IF EXISTS donations_status_check,
  ADD CONSTRAINT donations_status_check CHECK (status IN (
    'PENDING_PAYMENT',
    'PENDING_VERIFICATION',
    'CONFIRMED',
    'REJECTED',
    'FAILED',
    'VOIDED',
    'EXPIRED',
    'REFUNDED'
  ));

CREATE UNIQUE INDEX IF NOT EXISTS uq_donations_idempotency_key
  ON donations (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_donations_active_maribank_amount
  ON donations (amount_centavos)
  WHERE channel = 'MARIBANK_QRPH' AND status = 'PENDING_PAYMENT';

CREATE INDEX IF NOT EXISTS idx_donations_external_ref
  ON donations (external_payment_ref)
  WHERE external_payment_ref IS NOT NULL;

ALTER TABLE mass_intentions
  ADD COLUMN IF NOT EXISTS payment_status VARCHAR(24) NOT NULL DEFAULT 'NOT_REQUIRED';

ALTER TABLE mass_intentions
  DROP CONSTRAINT IF EXISTS mass_intentions_payment_status_check,
  ADD CONSTRAINT mass_intentions_payment_status_check CHECK (payment_status IN (
    'NOT_REQUIRED',
    'PENDING_PAYMENT',
    'PAID',
    'EXPIRED',
    'VOIDED',
    'REFUNDED'
  ));

ALTER TABLE mass_intentions
  DROP CONSTRAINT IF EXISTS mass_intentions_status_check,
  ADD CONSTRAINT mass_intentions_status_check CHECK (status IN (
    'AWAITING_PAYMENT',
    'PENDING_APPROVAL',
    'PENDING_REVIEW',
    'CONFIRMED',
    'OFFERED',
    'CANCELLED'
  ));

CREATE INDEX IF NOT EXISTS idx_mass_intentions_donation_id
  ON mass_intentions (donation_id)
  WHERE donation_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS inbound_bank_credits (
  id UUID PRIMARY KEY,
  provider VARCHAR(24) NOT NULL CHECK (provider IN ('MARIBANK')),
  reference_no VARCHAR(128) NOT NULL,
  email_message_id VARCHAR(255) NOT NULL UNIQUE,
  amount_centavos BIGINT NOT NULL CHECK (amount_centavos > 0),
  source_bank VARCHAR(120),
  account_last4 VARCHAR(8),
  transaction_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status VARCHAR(24) NOT NULL DEFAULT 'UNMATCHED' CHECK (status IN ('UNMATCHED', 'MATCHED', 'IGNORED')),
  matched_donation_id UUID REFERENCES donations(id),
  matched_at TIMESTAMPTZ,
  match_method VARCHAR(24) CHECK (match_method IN ('EXACT_AMOUNT', 'REFERENCE_CLAIM', 'MANUAL')),
  expires_at TIMESTAMPTZ NOT NULL,
  CONSTRAINT uq_inbound_bank_credit_ref UNIQUE (provider, reference_no)
);

CREATE INDEX IF NOT EXISTS idx_inbound_bank_credits_unmatched_amount
  ON inbound_bank_credits (provider, amount_centavos, transaction_at DESC)
  WHERE status = 'UNMATCHED';
