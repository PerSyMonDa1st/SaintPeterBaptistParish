ALTER TABLE notification_outbox
  ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS uq_official_receipts_active_donation
  ON official_receipts (source_type, source_id)
  WHERE source_type = 'DONATION' AND status = 'ISSUED';

CREATE UNIQUE INDEX IF NOT EXISTS uq_ledger_entries_reversal_target
  ON ledger_entries (reference_type, reference_id)
  WHERE reference_type IN ('LEDGER_REVERSAL', 'MASS_OFFERTORY_VOID') AND reference_id IS NOT NULL;
