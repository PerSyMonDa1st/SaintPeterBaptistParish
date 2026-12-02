# Quickstart & End-to-End Validation Guide: SPBP Parish Management Platform

**Feature**: `001-parish-management-platform`  
**References**: [plan.md](plan.md) · [data-model.md](data-model.md) · [public-api.md](contracts/public-api.md) · [admin-api.md](contracts/admin-api.md) · [sync-protocol.md](contracts/sync-protocol.md)

This guide defines the local dual-node development topology (simulating both the **Cloud Node** and the **Local Parish Office Node**) and runnable end-to-end validation scenarios that verify all specification requirements and Constitution gates.

---

## 1. Prerequisites

- **Node.js**: v22 LTS (`node -v`)
- **pnpm**: v9+ (`pnpm -v`)
- **Docker & Docker Compose**: v24+ (`docker compose version`)
- **Environment Files**:
  - `.env.cloud` (`NODE_ORIGIN=cloud`, Cloud PostgreSQL URL, Cloud MinIO/S3 bucket, `SYNC_SHARED_SECRET`, `FILE_ENCRYPTION_KEY`, PayMongo test keys, email provider/Mailpit SMTP)
  - `.env.local-office` (`NODE_ORIGIN=local`, Local PostgreSQL URL, Local MinIO bucket, `CLOUD_SYNC_BASE_URL=http://localhost:3000`, matching `SYNC_SHARED_SECRET` and `FILE_ENCRYPTION_KEY`)

---

## 2. Starting the Dual-Node Stack (Simulated Cloud + Local Parish Office)

Once implemented, run both nodes locally via Docker Compose profiles:

```bash
# 1. Start PostgreSQL (cloud + local), MinIO (cloud + local), and Mailpit (email preview)
docker compose -f docker-compose.dev.yml up -d

# 2. Apply Drizzle migrations and seed default funds, facilities, Mass schedules, and Super Admin on both DBs
pnpm db:migrate:cloud && pnpm db:seed:cloud
pnpm db:migrate:local && pnpm db:seed:local

# 3. Start Cloud app (port 3000), Local Office app (port 3001), and Local Sync Worker
pnpm dev:cloud        # http://localhost:3000 (NODE_ORIGIN=cloud)
pnpm dev:local        # http://localhost:3001 (NODE_ORIGIN=local)
pnpm dev:sync-worker  # Syncs port 3001 <-> port 3000
```

---

## 3. Automated Quality Gate Commands

```bash
pnpm typecheck          # TypeScript strict check
pnpm lint               # ESLint + Next.js rules
pnpm test:unit          # Vitest: centavo math, OR sequences, RBAC policies, URL allowlist, AES-GCM envelope
pnpm test:integration   # Vitest + PostgreSQL: dual-DB outbox sync replay, webhook idempotency, GiST slot locks
pnpm test:e2e           # Playwright: public giving, offline walk-in OR, live stream hub, QR verify, RBAC
```

---

## 4. End-to-End Validation Scenarios

### Scenario A — Multi-Channel Giving, Offertory Counts & Exact Reconciliation (`US1`, `SC-001`, `SC-002`, `SC-005`)
1. **Online Instant Donation (Cloud `:3000`)**: Submit a ₱500.00 Building Fund donation on `/give` without logging in, trigger the signed test payment webhook (`POST /api/webhooks/payments/paymongo`) twice with the same `provider_event_id`.
   - **Expected**: Exactly **one** Official Receipt (`WEB-2026-000001`) is issued; second webhook returns `{ duplicate: true }`; `/track/[code]` shows `CONFIRMED` with downloadable QR-coded PDF receipt; email appears in Mailpit.
2. **Manual Bank Transfer (Cloud `:3000`)**: Submit a ₱1,200.00 bank transfer with a proof image; verify it in Admin Portal (`TREASURER_FINANCE`).
   - **Expected**: Status moves `PENDING_VERIFICATION -> CONFIRMED`, issues `WEB-2026-000002`, posts to `ledger_entries`.
3. **Walk-In Cash Donation (Local `:3001`)**: Record a ₱350.00 walk-in cash donation while logged in as `SECRETARY_STAFF`.
   - **Expected**: Immediately prints/downloads `LOC-2026-000001` PDF with QR code in under 45 seconds.
4. **Mass Offertory Denomination Count (Local `:3001`)**: Record Sunday 8:00 AM Mass basket count (`10×₱100 + 5×₱20 = ₱1,100.00`) with witness name.
   - **Expected**: Server recomputes `110000` centavos and posts `OFFERTORY` income row to `ledger_entries`.
5. **Financial Report Check**: Open `/admin/reports/financial` after sync.
   - **Expected**: Exact centavo total equals `₱500.00 + ₱1,200.00 + ₱350.00 + ₱1,100.00 = ₱3,150.00`.

### Scenario B — Full Offline Outage, Zero Double-Booking & Bidirectional Sync (`US2`, `SC-003`, `SC-004`)
1. **Simulate Outage**: Stop `dev:sync-worker` (disconnecting Local `:3001` from Cloud `:3000`).
2. **Offline Local Walk-In (`:3001`)**: Record 2 cash donations (`LOC-2026-000002`, `LOC-2026-000003`), approve a walk-in Baptism on Main Church `2026-12-19 10:00–11:00 PHT`, and upload a `CONFIDENTIAL` PSA Birth Certificate PDF.
3. **Concurrent Online Activity (`:3000`)**: Submit an online Baptism request for the **exact same** `2026-12-19 10:00–11:00 PHT` slot with a confidential ID upload, plus an online donation (`WEB-2026-000003`).
   - **Expected before sync**: Online Baptism enters as `PENDING_APPROVAL` (`confirmed_slot = NULL`); local walk-in operates uninterrupted.
4. **Restore Connectivity**: Restart `dev:sync-worker` (or click "Sync Now" in Admin Sync Monitor).
   - **Expected**: Within 2 minutes, both DBs converge with 0 duplicate records, 0 OR collisions, both encrypted blobs replicate across MinIO instances with matching SHA-256 checksums, the local Baptism remains `APPROVED` & locked, and attempting to approve the overlapping online Baptism returns `409 Conflict` prompting staff to reschedule.

### Scenario C — QR Verification, Receipt Voiding & Certificate Revocation (`US3`, `US6`, `SC-006`)
1. Scan/visit `/verify/[token]` for `LOC-2026-000001`.
   - **Expected**: Loads in <3s showing `VALID`, `LOC-2026-000001`, date in PHT, and non-sensitive summary.
2. As `TREASURER_FINANCE`, void `LOC-2026-000001` with reason `"Duplicate cash entry"`.
   - **Expected**: Receipt stays in DB as `VOIDED`, negative `VOID_REVERSAL` entry adjusts ledger balance, immutable `audit_logs` row created, and `/verify/[token]` immediately displays `VOIDED`.
3. Issue a Baptismal Certificate (`CLOC-2026-000001`) from a register entry, verify `VALID` via QR, then revoke as `PARISH_PRIEST`.
   - **Expected**: `/verify/[token]` immediately displays `REVOKED`.

### Scenario D — Live Streaming Hub & Mass Intentions (`US4`, `SC-008`)
1. As `SECRETARY_STAFF`, create a `LIVE` session with a valid YouTube Live URL.
   - **Expected**: Public homepage displays "Live Now" banner; `/live` renders embedded player alongside Quick-Donate and Mass Intention forms. Rejects non-YouTube/Facebook embed URLs with `400`.
2. Submit a Mass intention for Sunday 9:00 AM Mass, confirm in Admin Portal, and print the celebrant intention sheet PDF.
3. Mark stream `ARCHIVED`.
   - **Expected**: "Live Now" banner clears and recording appears in the Mass Archive list.

### Scenario E — RBAC & RA 10173 Privacy Enforcement (`US6`, `SC-007`)
1. Log in as `MINISTRY_LEAD` and attempt to access `/api/admin/reports/financial`, `/api/admin/receipts/[id]/void`, and `/api/admin/documents/[confidentialId]/download`.
   - **Expected**: Every request returns `403 Forbidden`; confidential blobs stored in MinIO/S3 are unreadable ciphertext on disk.
2. Verify `/api/public/track/[code]` never exposes `staff_notes` or attached confidential files.
