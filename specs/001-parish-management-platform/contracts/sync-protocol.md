# Bidirectional Sync Protocol Contract (Local ↔ Cloud)

**Feature**: `001-parish-management-platform`  
**Initiator**: Local Parish Office Sync Worker (outbound HTTPS to Cloud Node — requires zero open inbound ports at the parish office).  
**Endpoints (exposed by Cloud Node)**: `/api/sync/*`

---

## 1. Node-to-Node Authentication

Every `/api/sync/*` request MUST include HMAC-SHA256 authentication headers signed with a shared provisioned node secret (`SYNC_SHARED_SECRET`, min 256-bit random key):

- `X-Sync-Node-Id`: Registered node identifier (e.g., `spbp-office-local-1`)
- `X-Sync-Timestamp`: Unix epoch seconds (rejected with `401` if skew > 300 seconds to prevent replay attacks)
- `X-Sync-Schema-Version`: Integer schema contract version supported by caller (e.g., `1`)
- `X-Sync-Signature`: `HMAC_SHA256(secret, method + "\n" + path + "\n" + timestamp + "\n" + sha256(rawBody))`

All sync traffic MUST run over TLS (HTTPS) in production.

---

## 2. Database Outbox Push (`POST /api/sync/push`)

Local worker pushes a chronological batch (default max `100` events per request) from its `sync_outbox` where `seq_id > last_pushed_seq_id`.

### Request
```json
{
  "nodeId": "spbp-office-local-1",
  "events": [
    {
      "seqId": 1042,
      "eventId": "019a3c7e-...",
      "originNode": "local",
      "entityType": "official_receipts",
      "entityId": "019a3c7e-...",
      "operation": "APPEND",
      "schemaVersion": 1,
      "payload": { "...": "..." },
      "createdAt": "2026-11-30T06:15:00.123Z"
    }
  ]
}
```

### Processing Guarantees (Cloud Side)
1. Processes events in strict `seqId` order inside a single transaction per batch (or savepoint per event).
2. For each `event`:
   - Checks `sync_inbox_applied` for `eventId`. If already present, marks `status: "DUPLICATE_SKIPPED"` (100% idempotent).
   - Applies entity mutation using deterministic rules (Section 4).
   - Inserts `eventId` into `sync_inbox_applied`.
   - **CRITICAL**: Applying a remote event MUST NOT re-emit a new `sync_outbox` event back to the sender (prevents infinite echo loops).
3. Returns the highest contiguous `ackedSeqId` and any flagged conflict records.

### Response (`200 OK`)
```json
{
  "ackedSeqId": 1042,
  "appliedCount": 1,
  "duplicateCount": 0,
  "conflicts": []
}
```

---

## 3. Database Outbox Pull (`GET /api/sync/pull`)

Local worker polls Cloud for new `cloud`-originated events since `last_pulled_seq_id`.

### Request
`GET /api/sync/pull?afterSeqId=512&limit=100`

### Response (`200 OK`)
```json
{
  "events": [
    {
      "seqId": 513,
      "eventId": "019a3d10-...",
      "originNode": "cloud",
      "entityType": "donations",
      "entityId": "019a3d10-...",
      "operation": "APPEND",
      "schemaVersion": 1,
      "payload": { "...": "..." },
      "createdAt": "2026-11-30T06:20:11.004Z"
    }
  ],
  "latestSeqId": 513,
  "hasMore": false
}
```

Local worker applies the pulled batch inside a PostgreSQL transaction using the exact same idempotent `sync_inbox_applied` applier (without echoing back to `sync_outbox`) and advances `sync_checkpoints.last_pulled_seq_id` only after commit succeeds.

---

## 4. Deterministic Conflict Resolution Rules

| Entity Category | Rule | Behavior |
| --- | --- | --- |
| **Append-Only Finance & Audit** (`official_receipts`, `receipt_voids`, `ledger_entries`, `mass_offertory_counts`, `audit_logs`, `sacramental_certificates`) | **No-Conflict Append** | Globally unique UUIDv7 + origin-prefixed OR/Cert numbers (`LOC-` vs `WEB-`). Always merges cleanly. |
| **Online Requests vs. Walk-In Approvals** (`sacramental_requests`, `facility_reservations`) | **Local Slot Lock Wins** | Cloud creates requests only as `PENDING_APPROVAL` (`confirmed_slot = NULL`). If an incoming remote `APPROVED` slot collides with an already-confirmed local slot (GiST exclusion violation), the local confirmation stays locked, the incoming request is stored as `PENDING_APPROVAL`, and a `sync_conflicts` alert row is created for staff review. |
| **Mutable Status Transitions** (donations, requests, intentions, certificates) | **Terminal State Precedence** | Terminal states (`VOIDED`, `REVOKED`, `CANCELLED`, `DECLINED`) take precedence over `COMPLETED` > `APPROVED`/`CONFIRMED` > `MISSING_REQUIREMENTS` > `PENDING_*`. |
| **Mutable Reference Data** (`families`, `parishioners`, `ministries`, `mass_schedules`, `livestream_sessions`) | **Version + Timestamp LWW with Audit** | Higher `(version, updated_at, origin_node='local')` wins; if both sides incremented from the same base version while disconnected, both snapshots are recorded in `sync_conflicts` for optional review. |

---

## 5. Asynchronous Encrypted Blob Replication

After DB outbox sync finishes (or in parallel on a separate queue loop), the local sync worker reconciles `document_attachments` rows where `local_synced_at IS NULL` (needs download from cloud) or `cloud_synced_at IS NULL` (needs upload to cloud).

### `POST /api/sync/blobs/presign`
Requests short-lived (5-minute) presigned S3/R2 upload or download URLs for missing blobs.

- **Request**: `{ attachmentId: "019...", direction: "UPLOAD" | "DOWNLOAD" }`
- **Response (`200 OK`)**: `{ presignedUrl: "https://...", storageKey: "...", expectedSha256Hex: "..." }`

### Upload Flow (`local` → `cloud`)
1. Local worker reads encrypted/standard blob bytes from local MinIO and verifies `sha256`.
2. Requests presigned `UPLOAD` URL from Cloud, streams bytes directly to Cloud S3/R2.
3. Calls `POST /api/sync/blobs/ack` (`{ attachmentId, side: "cloud", sha256Hex }`); Cloud verifies object exists in S3/R2 and marks `cloud_synced_at = now()` (emitted in outbox so local learns too).

### Download Flow (`cloud` → `local`)
1. Local worker requests presigned `DOWNLOAD` URL from Cloud, downloads blob, verifies `sha256 === expectedSha256Hex`.
2. Uploads bytes to local MinIO under identical `storage_key`.
3. Updates `local_synced_at = now()` locally (and notifies via outbox).

> Because `CONFIDENTIAL` files are AES-256-GCM envelope-encrypted at creation time, the sync worker transfers ciphertext directly without needing to decrypt during replication.

---

## 6. Sync-Safe Schema Compatibility

- Every outbox event carries `schemaVersion`.
- New columns added in future releases MUST be nullable or have safe defaults so a local parish office node running version `N` can still push/pull cleanly against a cloud node upgraded to version `N+1` until the office node updates.
- Unknown extra JSON keys in incoming `payload` MUST be ignored gracefully rather than causing deserialization failures.
