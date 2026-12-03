import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { loadTestEnv } from "./env";

export const QA_PREFIX = "[QA-TEST]";

export const SEED_IDS = {
  GEN_FUND_ID: "01900000-0000-7000-8000-000000000001",
  PARISH_HALL_ID: "01900000-0000-7000-8000-000000000012",
  SUPER_ADMIN_ID: "01900000-0000-7000-8000-000000000099",
} as const;

let pool: Pool | null = null;

function getTestPool(): Pool {
  if (!pool) {
    loadTestEnv();
    const connectionString =
      process.env.DATABASE_URL ||
      "postgres://spbp:spbp_dev_password@localhost:5433/spbp_cloud";
    pool = new Pool({ connectionString, max: 5 });
  }
  return pool;
}

export function makeRunTag(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${ts}-${rand}`;
}

export async function closeTestDbPool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

export async function cleanupQaTestRecords(): Promise<void> {
  const client = await getTestPool().connect();
  try {
    await client.query("BEGIN");
    // Bypass append-only prevent_delete() triggers and FK order issues during test cleanup.
    await client.query("SET LOCAL session_replication_role = 'replica'");

    await client.query(`
      DELETE FROM receipt_voids
      WHERE reason ILIKE '%[QA-TEST]%'
         OR official_receipt_id IN (
           SELECT id FROM official_receipts
           WHERE payer_name ILIKE '%[QA-TEST]%'
              OR fund_id IN (SELECT id FROM funds WHERE name ILIKE '%[QA-TEST]%' OR code LIKE 'QA%')
         )
    `);
    await client.query(`
      DELETE FROM ledger_entries
      WHERE description ILIKE '%[QA-TEST]%'
         OR fund_id IN (SELECT id FROM funds WHERE name ILIKE '%[QA-TEST]%' OR code LIKE 'QA%')
         OR reference_id IN (SELECT id FROM official_receipts WHERE payer_name ILIKE '%[QA-TEST]%')
         OR reference_id IN (
           SELECT id FROM mass_offertory_counts
           WHERE mass_time_label ILIKE '%[QA-TEST]%' OR witness_name ILIKE '%[QA-TEST]%'
         )
    `);
    await client.query(`
      DELETE FROM official_receipts
      WHERE payer_name ILIKE '%[QA-TEST]%'
         OR fund_id IN (SELECT id FROM funds WHERE name ILIKE '%[QA-TEST]%' OR code LIKE 'QA%')
    `);
    await client.query(`
      DELETE FROM mass_offertory_counts
      WHERE mass_time_label ILIKE '%[QA-TEST]%' OR witness_name ILIKE '%[QA-TEST]%'
    `);
    await client.query(`
      DELETE FROM donations
      WHERE donor_name ILIKE '%[QA-TEST]%' OR notes ILIKE '%[QA-TEST]%'
    `);
    await client.query(`
      DELETE FROM pledges
      WHERE donor_name ILIKE '%[QA-TEST]%'
    `);
    await client.query(`
      DELETE FROM funds
      WHERE name ILIKE '%[QA-TEST]%' OR code LIKE 'QA%'
    `);
    await client.query(`
      DELETE FROM sacramental_certificates
      WHERE purpose ILIKE '%[QA-TEST]%'
         OR revoked_reason ILIKE '%[QA-TEST]%'
         OR register_id IN (
           SELECT id FROM sacramental_registers
           WHERE subject_full_name ILIKE '%[QA-TEST]%' OR celebrant_name ILIKE '%[QA-TEST]%'
         )
    `);
    await client.query(`
      DELETE FROM sacramental_registers
      WHERE subject_full_name ILIKE '%[QA-TEST]%' OR celebrant_name ILIKE '%[QA-TEST]%'
    `);
    await client.query(`
      DELETE FROM sacramental_requests
      WHERE applicant_name ILIKE '%[QA-TEST]%' OR subject_details::text ILIKE '%[QA-TEST]%'
    `);
    await client.query(`
      DELETE FROM mass_intentions
      WHERE offered_for ILIKE '%[QA-TEST]%' OR requested_by_name ILIKE '%[QA-TEST]%'
    `);
    await client.query(`
      DELETE FROM livestream_sessions
      WHERE title ILIKE '%[QA-TEST]%' OR celebrant_name ILIKE '%[QA-TEST]%'
    `);
    await client.query(`
      DELETE FROM mass_schedules
      WHERE title ILIKE '%[QA-TEST]%'
    `);
    await client.query(`
      DELETE FROM facility_reservations
      WHERE requester_name ILIKE '%[QA-TEST]%' OR purpose ILIKE '%[QA-TEST]%'
    `);
    await client.query(`
      DELETE FROM parish_events
      WHERE title ILIKE '%[QA-TEST]%' OR description ILIKE '%[QA-TEST]%'
    `);
    await client.query(`
      DELETE FROM facilities
      WHERE name ILIKE '%[QA-TEST]%'
    `);
    await client.query(`
      DELETE FROM ministry_memberships
      WHERE role_title ILIKE '%[QA-TEST]%'
         OR ministry_id IN (SELECT id FROM ministries WHERE name ILIKE '%[QA-TEST]%')
         OR parishioner_id IN (
           SELECT id FROM parishioners WHERE first_name ILIKE '%[QA-TEST]%' OR last_name ILIKE '%[QA-TEST]%'
         )
    `);
    await client.query(`
      DELETE FROM parishioners
      WHERE first_name ILIKE '%[QA-TEST]%' OR last_name ILIKE '%[QA-TEST]%'
    `);
    await client.query(`
      DELETE FROM families
      WHERE family_name ILIKE '%[QA-TEST]%'
    `);
    await client.query(`
      DELETE FROM ministries
      WHERE name ILIKE '%[QA-TEST]%'
    `);
    await client.query(`
      DELETE FROM blog_posts
      WHERE title ILIKE '%[QA-TEST]%' OR slug LIKE 'qa-test-%'
    `);
    await client.query(`
      DELETE FROM document_attachments
      WHERE document_label ILIKE '%[QA-TEST]%'
         OR storage_key LIKE 'qa-test/%'
         OR original_filename LIKE 'qa-test-%'
    `);
    await client.query(`
      DELETE FROM notification_outbox
      WHERE template_vars::text ILIKE '%[QA-TEST]%'
         OR recipient ILIKE 'qa-test-%'
         OR dedupe_key LIKE 'QA-TEST-%'
    `);
    await client.query(`
      DELETE FROM sync_conflicts
      WHERE resolution_rule LIKE 'QA_TEST_%' OR local_snapshot::text ILIKE '%[QA-TEST]%'
    `);
    await client.query(`
      DELETE FROM parish_priests
      WHERE full_name ILIKE '%[QA-TEST]%' OR bio ILIKE '%[QA-TEST]%'
    `);
    await client.query(`
      DELETE FROM staff_sessions
      WHERE staff_user_id IN (
        SELECT id FROM staff_users WHERE email LIKE 'qa-test-%' OR full_name ILIKE '%[QA-TEST]%'
      )
    `);
    await client.query(`
      DELETE FROM staff_users
      WHERE email LIKE 'qa-test-%' OR full_name ILIKE '%[QA-TEST]%'
    `);
    await client.query(`
      DELETE FROM audit_logs
      WHERE after_state::text ILIKE '%[QA-TEST]%'
         OR before_state::text ILIKE '%[QA-TEST]%'
         OR after_state::text ILIKE '%qa-test-%'
         OR reason ILIKE '%[QA-TEST]%'
    `);
    await client.query(`
      DELETE FROM sync_outbox
      WHERE payload::text ILIKE '%[QA-TEST]%' OR payload::text ILIKE '%qa-test-%'
    `);

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function seedPendingBankDonationWithProof(tag: string): Promise<{
  donationId: string;
  attachmentId: string;
  trackingCode: string;
  donorName: string;
}> {
  const donationId = randomUUID();
  const attachmentId = randomUUID();
  const trackingCode = `QA-${tag.toUpperCase().slice(0, 12)}`;
  const donorName = `${QA_PREFIX} Bank Donor ${tag}`;
  const dbPool = getTestPool();

  await dbPool.query(
    `INSERT INTO document_attachments (
       id, owner_entity_type, owner_entity_id, document_label, sensitivity,
       storage_key, original_filename, mime_type, size_bytes, sha256_hex, origin_node
     ) VALUES ($1, 'DONATION_PROOF', $2, $3, 'STANDARD', $4, $5, 'image/png', 68, $6, 'cloud')`,
    [
      attachmentId,
      donationId,
      `${QA_PREFIX} BANK_SLIP`,
      `qa-test/${attachmentId}.png`,
      `qa-test-slip-${tag}.png`,
      "0".repeat(64),
    ]
  );

  await dbPool.query(
    `INSERT INTO donations (
       id, tracking_code, fund_id, donor_name, is_anonymous, amount_centavos,
       channel, status, external_payment_ref, proof_attachment_id, notes, origin_node
     ) VALUES ($1, $2, $3, $4, false, 50000, 'MANUAL_BANK_TRANSFER', 'PENDING_VERIFICATION', $5, $6, $7, 'cloud')`,
    [
      donationId,
      trackingCode,
      SEED_IDS.GEN_FUND_ID,
      donorName,
      `QA-REF-${tag}`,
      attachmentId,
      `${QA_PREFIX} bank proof`,
    ]
  );

  return { donationId, attachmentId, trackingCode, donorName };
}

export async function seedSacramentalRequest(tag: string): Promise<{
  id: string;
  trackingCode: string;
  applicantName: string;
}> {
  const id = randomUUID();
  const trackingCode = `QA-SAC-${tag.toUpperCase().slice(0, 10)}`;
  const applicantName = `${QA_PREFIX} Applicant ${tag}`;

  await getTestPool().query(
    `INSERT INTO sacramental_requests (
       id, tracking_code, request_kind, sacrament_type, status,
       applicant_name, applicant_phone, subject_details, origin_node
     ) VALUES ($1, $2, 'BOOKING', 'BAPTISM', 'PENDING_APPROVAL', $3, '+639171234567', $4, 'cloud')`,
    [
      id,
      trackingCode,
      applicantName,
      JSON.stringify({ candidateName: `${QA_PREFIX} Baby ${tag}` }),
    ]
  );

  return { id, trackingCode, applicantName };
}

export async function seedMassIntention(tag: string): Promise<{
  id: string;
  trackingCode: string;
  offeredFor: string;
}> {
  const id = randomUUID();
  const trackingCode = `QA-MI-${tag.toUpperCase().slice(0, 10)}`;
  const offeredFor = `${QA_PREFIX} Intention ${tag}`;

  await getTestPool().query(
    `INSERT INTO mass_intentions (
       id, tracking_code, target_mass_date, target_mass_time,
       intention_type, offered_for, requested_by_name, status, origin_node
     ) VALUES ($1, $2, '2027-06-20', '09:00:00', 'THANKSGIVING', $3, $4, 'PENDING_APPROVAL', 'cloud')`,
    [id, trackingCode, offeredFor, `${QA_PREFIX} Requester ${tag}`]
  );

  return { id, trackingCode, offeredFor };
}

export async function seedFacilityReservation(tag: string): Promise<{
  id: string;
  trackingCode: string;
  requesterName: string;
  purpose: string;
}> {
  const id = randomUUID();
  const trackingCode = `QA-FAC-${tag.toUpperCase().slice(0, 10)}`;
  const requesterName = `${QA_PREFIX} Hall Requester ${tag}`;
  const purpose = `${QA_PREFIX} Event ${tag}`;

  await getTestPool().query(
    `INSERT INTO facility_reservations (
       id, tracking_code, facility_id, requester_name, requester_phone,
       purpose, requested_slot, status, origin_node
     ) VALUES (
       $1, $2, $3, $4, '+639171234567', $5,
       '[2027-08-15T01:00:00Z,2027-08-15T03:00:00Z)'::tstzrange, 'PENDING_APPROVAL', 'cloud'
     )`,
    [id, trackingCode, SEED_IDS.PARISH_HALL_ID, requesterName, purpose]
  );

  return { id, trackingCode, requesterName, purpose };
}

export async function seedSyncConflict(tag: string): Promise<{
  id: string;
  resolutionRule: string;
}> {
  const id = randomUUID();
  const resolutionRule = `QA_TEST_${tag.toUpperCase().replace(/[^A-Z0-9]/g, "_").slice(0, 12)}`;

  await getTestPool().query(
    `INSERT INTO sync_conflicts (
       id, entity_type, entity_id, local_snapshot, remote_snapshot, resolution_rule
     ) VALUES ($1, 'facility_reservations', $2, $3, $4, $5)`,
    [
      id,
      randomUUID(),
      JSON.stringify({ note: `${QA_PREFIX} local ${tag}` }),
      JSON.stringify({ note: `${QA_PREFIX} remote ${tag}` }),
      resolutionRule,
    ]
  );

  return { id, resolutionRule };
}

export async function seedFailedNotification(tag: string): Promise<{
  id: string;
  recipient: string;
  lastError: string;
}> {
  const id = randomUUID();
  const recipient = `qa-test-notif-${tag}@spbp.local`;
  const lastError = `${QA_PREFIX} SMTP connection refused (${tag})`;

  await getTestPool().query(
    `INSERT INTO notification_outbox (
       id, dedupe_key, channel, recipient, template_name, template_vars,
       status, attempt_count, last_error, origin_node
     ) VALUES ($1, $2, 'EMAIL', $3, 'DONATION_CONFIRMED', $4, 'FAILED_PERMANENT', 5, $5, 'cloud')`,
    [
      id,
      `QA-TEST-FAIL-${tag}`,
      recipient,
      JSON.stringify({ donorName: `${QA_PREFIX} Notif ${tag}` }),
      lastError,
    ]
  );

  return { id, recipient, lastError };
}

export async function seedSentNotification(tag: string): Promise<{
  id: string;
  recipient: string;
}> {
  const id = randomUUID();
  const recipient = `qa-test-sent-${tag}@spbp.local`;

  await getTestPool().query(
    `INSERT INTO notification_outbox (
       id, dedupe_key, channel, recipient, template_name, template_vars,
       status, attempt_count, sent_at, origin_node
     ) VALUES ($1, $2, 'EMAIL', $3, 'DONATION_CONFIRMED', $4, 'SENT', 1, now(), 'cloud')`,
    [
      id,
      `QA-TEST-SENT-${tag}`,
      recipient,
      JSON.stringify({ donorName: `${QA_PREFIX} SentNotif ${tag}` }),
    ]
  );

  return { id, recipient };
}
