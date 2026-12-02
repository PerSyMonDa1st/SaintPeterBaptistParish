# Admin Portal API & RBAC Contracts

**Feature**: `001-parish-management-platform`  
**Base Path**: `/api/admin/*`  
**Authentication**: HTTP-only, `SameSite=Lax`, `Secure` session cookie validated against PostgreSQL `staff_sessions` (works 100% offline on the local parish office node). All mutating endpoints enforce CSRF origin checks and write `audit_logs` + `sync_outbox` events inside the domain transaction.

---

## 1. RBAC Permission Matrix

| Capability / Domain | `SUPER_ADMIN` | `PARISH_PRIEST` | `SECRETARY_STAFF` | `TREASURER_FINANCE` | `MINISTRY_LEAD` |
| --- | :---: | :---: | :---: | :---: | :---: |
| Staff User & Role Management | Full | Read | — | — | — |
| Sync Status & Manual Trigger | Full | Read | Read / Trigger | Read / Trigger | — |
| Walk-In Cash Donation & OR Print | Full | Read | Create / Print | Full | — |
| Fund & Recurring Pledge Management | Full | Read | Read / Update Pledge | Full | — |
| Bank Transfer Proof Verification | Full | Read | Verify | Full | — |
| Mass Offertory Denomination Counts | Full | Read | Create | Full | — |
| Void Official Receipt / Reversal | Full | Full | — | Full | — |
| Parish Expenses & Financial Reports | Full | Read / Export | — | Full | — |
| Sacramental Requests & Slot Approval | Full | Full | Full | — | — |
| Confidential Sacramental Docs View | Full | Full | Full | — | — |
| Sacramental Registers & Certificates | Full | Full | Create / Print | — | — |
| Revoke Sacramental Certificate | Full | Full | — | — | — |
| Mass Schedules & Intention Sheets | Full | Full | Full | — | Read |
| Live Streaming Hub Control | Full | Full | Full | — | Full (Liturgical/Media) |
| Facility Reservations & Events | Full | Full | Full | Read | Request / View Own |
| Parishioner, Family & Ministry Registry | Full | Full | Full | Read | Read/Update Own Ministry |
| Immutable Audit Log Viewer | Full | Full | — | Finance Logs | — |

---

## 2. Authentication Endpoints

- `POST /api/admin/auth/login` — Verifies email + Argon2id password hash, creates `staff_sessions` row, sets HTTP-only cookie.
- `POST /api/admin/auth/logout` — Deletes session row and clears cookie.
- `GET /api/admin/auth/me` — Returns authenticated staff profile, role, active node (`local` | `cloud`), and sync connectivity badge.

---

## 3. Giving, Offertory, Receipts & Finance Endpoints

### `GET/POST/PATCH /api/admin/funds` & `GET/PATCH /api/admin/pledges/[id]`
Manages parish fund designations (`code`, `name`, `description`, `isPublicGivingEnabled`, `isActive`) and updates recurring pledge statuses (`ACTIVE`, `PAUSED`, `COMPLETED`, `CANCELLED`).

### `POST /api/admin/donations/walk-in`
Records a named walk-in cash donation (or stipend) and immediately issues an origin-prefixed Official Receipt (`LOC-YYYY-NNNNNN` on local node, `WEB-YYYY-NNNNNN` on cloud node).

- **Request**: `{ fundId, pledgeId?, parishionerId?, donorName, donorEmail?, donorPhone?, isAnonymous?, amountCentavos, notes? }`
- **Response (`201 Created`)**: `{ donation, officialReceipt, receiptPdfUrl }`

### `POST /api/admin/donations/[id]/verify`
Approves or rejects a `PENDING_VERIFICATION` manual bank transfer.
- **Request**: `{ decision: "CONFIRMED" | "REJECTED", reason?: string }`
- **Behavior on `CONFIRMED`**: Issues Official Receipt, writes `INCOME` ledger entry, enqueues confirmation email, logs audit entry.

### `POST /api/admin/offertory-counts`
Records an anonymous Mass offertory collection with cash denomination breakdown.
- **Request**: `{ massScheduleId?, massDate, massTimeLabel, fundId, denominations: Record<string, number>, witnessName, depositReference? }`
- **Validation**: Server recomputes `totalCentavos` directly from `denominations`; rejects negative counts or mismatched client totals with `400`. Posts `INCOME` (`OFFERTORY`) entry to `ledger_entries`.

### `GET /api/admin/receipts/[id]/pdf`
Returns printable PDF Official Receipt with embedded QR code (`Content-Type: application/pdf`).

### `POST /api/admin/receipts/[id]/void`
Voids an issued Official Receipt (`TREASURER_FINANCE`, `PARISH_PRIEST`, `SUPER_ADMIN` only).
- **Request**: `{ reason: string }` (min 5 chars)
- **Behavior**: Inserts `receipt_voids`, transitions `official_receipts.status = 'VOIDED'`, writes negative `VOID_REVERSAL` `ledger_entries` row, writes `audit_logs`, emits `sync_outbox`. Never deletes the original receipt.

### `POST /api/admin/ledger/expenses`
Records a parish expense (`EXPENSE` row with negative `amount_centavos` in `ledger_entries`) with optional receipt/voucher attachment.

### `GET /api/admin/reports/financial`
Query params: `fromDate` (`YYYY-MM-DD` PHT), `toDate` (`YYYY-MM-DD` PHT), `fundId?`, `format=json|csv|pdf`.
- Returns reconciled totals grouped by fund and payment channel: Online Gateway, Verified Bank Transfer, Walk-In Cash, Mass Offertory Counts, Stipends/Fees, Void Reversals, Parish Expenses, and Net Balance (exact centavos + formatted PHP strings).

---

## 4. Sacraments, Mass Intentions & Live Streaming Endpoints

### `GET /api/admin/sacraments/requests` & `PATCH /api/admin/sacraments/requests/[id]`
Lists and transitions sacramental requests (`MISSING_REQUIREMENTS`, `APPROVED`, `COMPLETED`, `DECLINED`, `CANCELLED`).
- **On `APPROVED`**: Validates `venueId`, `celebrantId`, and `confirmedSlot` (`TSTZRANGE`). PostgreSQL `EXCLUDE USING gist` enforces zero double-booking; returns `409 Conflict` with conflicting booking details if overlapping. Optionally collects/links stipend OR and enqueues approval email.

### `POST /api/admin/sacraments/registers`
Records a canonical sacramental register entry (`book_number`, `page_number`, `line_number`, `sacrament_date`, `canonical_data`).

### `POST /api/admin/sacraments/certificates` & `GET /api/admin/sacraments/certificates/[id]/pdf`
Issues a QR-verified Sacramental Certificate (`CLOC-` / `CWEB-` series) from a `sacramental_registers` entry and streams the printable PDF.

### `POST /api/admin/sacraments/certificates/[id]/revoke`
Marks a certificate `REVOKED` with mandatory `reason` (`PARISH_PRIEST` / `SUPER_ADMIN` only) so QR scans immediately reflect revocation.

### `GET /api/admin/mass-intentions/sheet`
Query params: `date=YYYY-MM-DD`, `massScheduleId?`, `format=json|pdf`.
- Generates the printable celebrant intention sheet grouped by intention type (`THANKSGIVING`, `SOUL`, `PETITION`, `HEALING`, etc.) for confirmed intentions on that Mass.

### `POST /api/admin/livestreams` & `PATCH /api/admin/livestreams/[id]`
Creates/updates YouTube Live or Facebook Live embeds, toggles `LIVE` status (auto-archiving previous active stream if replaced), or marks a stream `ARCHIVED`. Strictly validates source URL against YouTube/Facebook allowlists.

---

## 5. Facilities, Registry, Documents, Audit & Sync Admin Endpoints

- `GET/POST/PATCH /api/admin/facilities` & `/api/admin/facilities/reservations/[id]` — Facility CRUD and reservation approval (returns `409 Conflict` on overlapping `confirmed_slot`).
- `GET/POST/PATCH /api/admin/events` — Public & internal parish events calendar management.
- `GET/POST/PATCH /api/admin/families`, `/api/admin/parishioners`, `/api/admin/ministries` — Directory & ministry roster CRUD (scoped to `staff_users.ministry_id` when role is `MINISTRY_LEAD`).
- `GET /api/admin/documents/[id]/download` — Enforces RBAC (blocks `TREASURER_FINANCE` and `MINISTRY_LEAD` from `CONFIDENTIAL` sacramental attachments), decrypts AES-256-GCM blob on-the-fly from MinIO/S3, and logs access in `audit_logs`.
- `GET /api/admin/audit-logs` — Paginated, filterable immutable audit trail viewer.
- `GET /api/admin/sync/status` & `POST /api/admin/sync/trigger` — Shows last sync time, pending outbox count, pending blob count, unresolved `sync_conflicts`, and triggers an immediate manual sync cycle on the local node.
- `POST /api/admin/sync/conflicts/[id]/resolve` — Marks a flagged `sync_conflicts` item reviewed/resolved with audit log.
