---

description: "Actionable, dependency-ordered implementation tasks for SPBP Parish Management Platform"
---

# Tasks: SPBP Parish Management Platform

**Input**: Design documents from `/specs/001-parish-management-platform/`

**Prerequisites**: [plan.md](plan.md) (required), [spec.md](spec.md) (required), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Automated unit, integration, and end-to-end tests ARE included as mandated by Constitution Principle VI (sync replay, financial centavo accuracy, gapless OR numbering, GiST slot locking, and RBAC enforcement).

**Organization**: Tasks are grouped by user story in strict priority order (`P1` â†’ `P2` â†’ `P3`) so each story is an independently testable increment. All entity field constraints are canonically defined in [data-model.md](data-model.md) and cited via `Entity.field` references.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: User story label (`[US1]`â€“`[US6]`) for story phase tasks only
- Every task includes exact repository file paths from [plan.md](plan.md)

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Initialize the single-repository Next.js 15 TypeScript project, Drizzle ORM tooling, test harnesses, and dual-node Docker Compose environments.

- [X] T001 Initialize Next.js 15 App Router TypeScript project and core dependencies (`next`, `react`, `drizzle-orm`, `pg`, `zod`, `@node-rs/argon2`, `@aws-sdk/client-s3`, `pdf-lib`, `qrcode`, `date-fns`, `tailwindcss`) in `package.json`, `tsconfig.json`, and `next.config.ts`
- [X] T002 [P] Configure ESLint, Prettier, strict TypeScript compiler checks, and package scripts (`typecheck`, `lint`, `test:unit`, `test:integration`, `test:e2e`, `db:migrate:*`, `db:seed:*`) in `eslint.config.mjs` and `package.json`
- [X] T003 [P] Configure Vitest unit/integration runners and Playwright E2E runner in `vitest.config.ts` and `playwright.config.ts`
- [X] T004 [P] Create multi-stage Docker image and dual-node development/production Compose stacks (PostgreSQL 16, MinIO, Mailpit, Next.js app, sync worker) in `docker/Dockerfile`, `docker/docker-compose.dev.yml`, and `docker/docker-compose.local-office.yml`
- [X] T005 [P] Create validated environment loader and example templates for Cloud and Local Parish Office nodes (`NODE_ORIGIN`, `DATABASE_URL`, S3/MinIO, `SYNC_SHARED_SECRET`, `FILE_ENCRYPTION_KEY`, PayMongo/Xendit, email) in `src/lib/env.ts`, `.env.cloud.example`, and `.env.local-office.example`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared PostgreSQL infrastructure, core domain primitives, offline-capable staff auth/RBAC, encrypted object storage, transactional outbox writer, and notification outbox that EVERY user story depends on.

**âš ï¸ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T006 Configure PostgreSQL connection pool, Drizzle client, and initial extension migration (`btree_gist`, shared `node_origin` and `staff_role` enums, plus shared `prevent_delete()` trigger function for append-only tables per `data-model.md` Â§Global Schema Conventions) in `src/db/index.ts`, `drizzle.config.ts`, `src/db/schema/common.ts`, and `src/db/migrations/0000_extensions_and_enums.sql`
- [X] T007 [P] Implement `Asia/Manila` (`UTC+8`) timezone/fiscal-year helpers, UUIDv7 generator, cryptographically random tracking code generator, and HMAC-SHA256 QR verification token utilities in `src/lib/time.ts`, `src/lib/ids.ts`, and `src/lib/verify-token.ts`
- [X] T008 [P] Define foundational Drizzle schemas for `ministries`, `facilities`, `staff_users`, `staff_sessions`, and `audit_logs` enforcing all constraints from `data-model.md` (`ministries.id`, `ministries.name`, `ministries.category`, `ministries.is_active`, `ministries.origin_node`, `ministries.updated_at`; `facilities.id`, `facilities.name`, `facilities.suggested_fee_centavos`, `facilities.is_public_bookable`, `facilities.is_active`, `facilities.origin_node`, `facilities.updated_at`; `staff_users.id`, `staff_users.email`, `staff_users.full_name`, `staff_users.password_hash`, `staff_users.role`, `staff_users.ministry_id`, `staff_users.is_active`, `staff_users.origin_node`, `staff_users.updated_at`, `staff_users.created_at`; `staff_sessions.id`, `staff_sessions.staff_user_id`, `staff_sessions.expires_at`, `staff_sessions.created_at`; `audit_logs.id`, `audit_logs.actor_id`, `audit_logs.actor_role`, `audit_logs.origin_node`, `audit_logs.action`, `audit_logs.entity_type`, `audit_logs.entity_id`, `audit_logs.reason`, `audit_logs.created_at`) in `src/db/schema/auth.ts` and `src/db/schema/base-lookup.ts`
- [X] T009 [P] Define Drizzle schemas for `sync_outbox`, `sync_inbox_applied`, `sync_checkpoints`, `sync_conflicts`, `document_attachments`, and `notification_outbox` enforcing all constraints from `data-model.md` (`sync_outbox.seq_id`, `sync_outbox.event_id`, `sync_outbox.origin_node`, `sync_outbox.entity_type`, `sync_outbox.entity_id`, `sync_outbox.operation`, `sync_outbox.schema_version`, `sync_outbox.payload`, `sync_outbox.created_at`; `sync_inbox_applied.event_id`, `sync_inbox_applied.origin_node`, `sync_inbox_applied.applied_at`; `sync_checkpoints.peer_id`, `sync_checkpoints.last_pushed_seq_id`, `sync_checkpoints.last_pulled_seq_id`; `sync_conflicts.id`, `sync_conflicts.entity_type`, `sync_conflicts.entity_id`, `sync_conflicts.local_snapshot`, `sync_conflicts.remote_snapshot`, `sync_conflicts.resolution_rule`, `sync_conflicts.resolved_by`, `sync_conflicts.created_at`; `document_attachments.id`, `document_attachments.owner_entity_type`, `document_attachments.owner_entity_id`, `document_attachments.document_label`, `document_attachments.sensitivity`, `document_attachments.storage_key`, `document_attachments.original_filename`, `document_attachments.mime_type`, `document_attachments.size_bytes`, `document_attachments.sha256_hex`, `document_attachments.wrapped_dek`, `document_attachments.encryption_iv`, `document_attachments.encryption_tag`, `document_attachments.origin_node`, `document_attachments.created_at`; `notification_outbox.id`, `notification_outbox.dedupe_key`, `notification_outbox.channel`, `notification_outbox.recipient`, `notification_outbox.template_name`, `notification_outbox.template_vars`, `notification_outbox.status`, `notification_outbox.attempt_count`, `notification_outbox.origin_node`, `notification_outbox.created_at`) and generate SQL migration with `prevent_delete()` triggers on `audit_logs` and `sync_outbox` in `src/db/schema/sync.ts`, `src/db/schema/documents-notifications.ts`, and `src/db/migrations/0001_foundational.sql`
- [X] T010 Implement transactional `sync_outbox` event emitter and immutable `audit_logs` writer helpers (supporting `skipOutbox` flag when applying remote sync events to prevent echo loops) in `src/lib/sync/outbox.ts` and `src/lib/audit.ts`
- [X] T011 [P] Implement Argon2id password hashing, PostgreSQL `staff_sessions` cookie management, CSRF origin verification, and centralized 5-role RBAC policy guard matching `contracts/admin-api.md` Â§1 in `src/lib/auth/password.ts`, `src/lib/auth/session.ts`, and `src/lib/auth/rbac.ts`
- [X] T012 [P] Implement S3/MinIO object storage client, magic-byte MIME/size validator (JPEG/PNG/WebP/PDF, max 10 MB), and AES-256-GCM per-file DEK envelope encryption/decryption for `CONFIDENTIAL` attachments in `src/lib/storage/s3.ts`, `src/lib/storage/crypto.ts`, and `src/lib/storage/attachments.ts`
- [X] T013 [P] Implement `notification_outbox` enqueue service, pluggable `NotificationProvider` email adapter (Resend/SMTP), typed future `SmsChannelAdapter` interface, and outbox delivery worker in `src/lib/notifications/enqueue.ts`, `src/lib/notifications/providers.ts`, and `src/worker/notification-worker.ts`
- [X] T014 Implement Admin Auth API endpoints (`POST /api/admin/auth/login`, `POST /api/admin/auth/logout`, `GET /api/admin/auth/me`) and shared JSON/Zod API error handler in `src/app/api/admin/auth/login/route.ts`, `src/app/api/admin/auth/logout/route.ts`, `src/app/api/admin/auth/me/route.ts`, and `src/lib/http.ts`
- [X] T015 [P] Build shared mobile-first public site layout (navigation, Live Now indicator slot, footer) and RBAC-aware Admin Portal shell (sidebar, active node badge, login page) in `src/app/(public)/layout.tsx`, `src/app/admin/layout.tsx`, `src/app/admin/login/page.tsx`, and `src/components/ui/`
- [X] T016 [P] Create idempotent database seed script for initial funds (`GEN`, `BLDG`, `CARITAS`, `STIPEND`), default facilities, base Mass schedules, and Super Admin user in `src/db/seed.ts`
- [X] T017 [P] Add foundational unit tests for `Asia/Manila` date/fiscal-year cutoffs, RBAC permission matrix across all 5 roles, AES-256-GCM envelope encryption roundtrip, magic-byte file validator, and HMAC verification tokens in `tests/unit/foundational.test.ts`

**Checkpoint**: Foundation ready â€” PostgreSQL schema base, offline staff auth/RBAC, encrypted storage, outbox writer, and notification queue are verified. User story phases can now proceed.

---

## Phase 3: User Story 1 - Online & Walk-In Cash Giving, Donations, and Offertory Counts (Priority: P1) ðŸŽ¯ MVP

**Goal**: Deliver full multi-channel PHP giving (PayMongo/Xendit instant online checkout, manual bank transfer proof upload, recurring pledges, walk-in cash with instant gapless `LOC-`/`WEB-` Official Receipts, anonymous Mass offertory denomination counts, QR-coded PDF receipts, and unified ledger posting).

**Independent Test**: Submit an online donation + duplicate webhook retry, submit & verify a manual bank transfer proof, record a walk-in cash donation, log a Mass offertory denomination count, and verify gapless `WEB-`/`LOC-` Official Receipts, QR-coded PDF generation, and exact centavo reconciliation in `ledger_entries`.

### Tests for User Story 1 âš ï¸

> **NOTE: Write these tests FIRST and verify they fail before implementation**

- [X] T018 [P] [US1] Write unit tests for PHP centavo math, Mass offertory denomination sum validation, and OR number formatting (`LOC-YYYY-NNNNNN` / `WEB-YYYY-NNNNNN`) in `tests/unit/finance.test.ts`
- [X] T019 [P] [US1] Write PostgreSQL integration tests for concurrent gapless `document_sequences` (`'OR'`) allocation, duplicate PayMongo webhook idempotency (`payment_webhook_events`), manual bank proof approval, DB-level `DELETE` rejection on append-only finance tables, and exact centavo `ledger_entries` reconciliation in `tests/integration/giving-finance.test.ts`

### Implementation for User Story 1

- [X] T020 [P] [US1] Define Drizzle schemas for `funds`, `pledges`, `donations`, `payment_webhook_events`, `mass_offertory_counts`, `document_sequences`, `official_receipts`, `receipt_voids`, and `ledger_entries` enforcing all constraints from `data-model.md` (`funds.id`, `funds.code`, `funds.name`, `funds.is_public_giving_enabled`, `funds.is_active`, `funds.origin_node`, `funds.updated_at`; `pledges.id`, `pledges.tracking_code`, `pledges.parishioner_id`, `pledges.donor_name`, `pledges.fund_id`, `pledges.amount_centavos`, `pledges.frequency`, `pledges.status`, `pledges.start_date`, `pledges.origin_node`, `pledges.updated_at`, `pledges.created_at`; `donations.id`, `donations.tracking_code`, `donations.fund_id`, `donations.pledge_id`, `donations.parishioner_id`, `donations.donor_name`, `donations.is_anonymous`, `donations.amount_centavos`, `donations.channel`, `donations.status`, `donations.proof_attachment_id`, `donations.verified_by`, `donations.origin_node`, `donations.updated_at`, `donations.created_at`; `payment_webhook_events.id`, `payment_webhook_events.provider`, `payment_webhook_events.provider_event_id`, `payment_webhook_events.event_type`, `payment_webhook_events.payload`, `payment_webhook_events.processed_at`; `mass_offertory_counts.id`, `mass_offertory_counts.mass_schedule_id`, `mass_offertory_counts.mass_date`, `mass_offertory_counts.mass_time_label`, `mass_offertory_counts.fund_id`, `mass_offertory_counts.denominations`, `mass_offertory_counts.total_centavos`, `mass_offertory_counts.counted_by`, `mass_offertory_counts.witness_name`, `mass_offertory_counts.status`, `mass_offertory_counts.origin_node`, `mass_offertory_counts.created_at`; `document_sequences.sequence_type`, `document_sequences.origin_node`, `document_sequences.fiscal_year`, `document_sequences.last_number`; `official_receipts.id`, `official_receipts.or_number`, `official_receipts.origin_node`, `official_receipts.verification_token`, `official_receipts.source_type`, `official_receipts.source_id`, `official_receipts.fund_id`, `official_receipts.payer_name`, `official_receipts.amount_centavos`, `official_receipts.payment_method`, `official_receipts.issued_by`, `official_receipts.issued_at`, `official_receipts.status`; `receipt_voids.id`, `receipt_voids.official_receipt_id`, `receipt_voids.voided_by`, `receipt_voids.reason`, `receipt_voids.origin_node`, `receipt_voids.voided_at`; `ledger_entries.id`, `ledger_entries.entry_date`, `ledger_entries.entry_type`, `ledger_entries.category`, `ledger_entries.fund_id`, `ledger_entries.payment_channel`, `ledger_entries.amount_centavos`, `ledger_entries.description`, `ledger_entries.recorded_by`, `ledger_entries.origin_node`, `ledger_entries.created_at`) and generate SQL migration with `prevent_delete()` triggers on append-only finance tables (leaving cross-story `parishioner_id` and `mass_schedule_id` FKs deferred to `0004`/`0005` per `data-model.md`) in `src/db/schema/finance.ts` and `src/db/migrations/0002_finance.sql`
- [X] T021 [P] [US1] Implement PHP centavo formatting/validation, Mass offertory denomination recomputation, locked gapless `document_sequences` allocator (`SELECT ... FOR UPDATE` for `'OR'` and `'CERT'`), Official Receipt issuer, and `ledger_entries` poster (writing atomic `sync_outbox` events) in `src/lib/finance/centavos.ts`, `src/lib/finance/denominations.ts`, `src/lib/finance/receipts.ts`, and `src/lib/finance/ledger.ts`
- [X] T022 [P] [US1] Implement `PaymentGateway` interface, PayMongo Checkout Session & HMAC webhook verifier adapter, and Xendit adapter contract in `src/lib/payments/types.ts`, `src/lib/payments/paymongo.ts`, `src/lib/payments/xendit.ts`, and `src/lib/payments/index.ts`
- [X] T023 [P] [US1] Implement pure-TypeScript Official Receipt PDF generator with embedded QR code (`pdf-lib` + `qrcode`) in `src/lib/pdf/official-receipt.ts`
- [X] T024 [US1] Implement public giving API routes (`GET /api/public/funds`, `POST /api/public/donations/checkout`, `POST /api/public/donations/manual-bank`, `POST /api/public/pledges`) and signed idempotent payment webhook receiver (`POST /api/webhooks/payments/[provider]`) per `contracts/public-api.md` Â§1 in `src/app/api/public/funds/route.ts`, `src/app/api/public/donations/checkout/route.ts`, `src/app/api/public/donations/manual-bank/route.ts`, `src/app/api/public/pledges/route.ts`, and `src/app/api/webhooks/payments/[provider]/route.ts`
- [X] T025 [US1] Implement Admin giving, fund/pledge & offertory API routes (`GET/POST/PATCH /api/admin/funds`, `GET/PATCH /api/admin/pledges/[id]`, `POST /api/admin/donations/walk-in`, `POST /api/admin/donations/[id]/verify`, `POST /api/admin/offertory-counts`, `GET /api/admin/receipts/[id]/pdf`) enforcing RBAC and atomic audit/outbox writes per `contracts/admin-api.md` Â§3 in `src/app/api/admin/funds/route.ts`, `src/app/api/admin/pledges/[id]/route.ts`, `src/app/api/admin/donations/walk-in/route.ts`, `src/app/api/admin/donations/[id]/verify/route.ts`, `src/app/api/admin/offertory-counts/route.ts`, and `src/app/api/admin/receipts/[id]/pdf/route.ts`
- [X] T026 [US1] Implement public QR verification API and page (`GET /api/public/verify/[token]`, `/verify/[token]`) plus donation tracking & PDF download (`GET /api/public/track/[trackingCode]`, `GET /api/public/track/[trackingCode]/receipt.pdf`) for Official Receipts per `contracts/public-api.md` Â§4 in `src/app/api/public/verify/[token]/route.ts`, `src/app/(public)/verify/[token]/page.tsx`, `src/app/api/public/track/[trackingCode]/route.ts`, `src/app/api/public/track/[trackingCode]/receipt.pdf/route.ts`, and `src/app/(public)/track/page.tsx`
- [X] T027 [P] [US1] Build public mobile-first Giving & Pledges UI (`/give`: fund selector, instant GCash/Maya/QR Ph/Card checkout, manual bank transfer proof upload, recurring pledge registration, tracking receipt display) in `src/app/(public)/give/page.tsx` and `src/components/giving/`
- [X] T028 [P] [US1] Build Admin Walk-In Cash Giving + Instant OR Print UI, Fund/Pledge Manager, Bank Proof Verification Queue, and Mass Offertory Denomination Counter UI in `src/app/admin/giving/page.tsx` and `src/app/admin/offertory/page.tsx`

**Checkpoint**: User Story 1 (MVP) is complete and independently testable across online checkout, manual bank transfers, walk-in cash receipts, Mass offertory counts, and QR receipt verification.

---

## Phase 4: User Story 2 - Offline-Capable Parish Office Operations & Bidirectional Sync (Priority: P1)

**Goal**: Enable uninterrupted offline parish office transactions and automatic/manual bidirectional PostgreSQL outbox + encrypted blob synchronization between the Local Parish Office Node and Cloud Node with zero duplicates and deterministic conflict handling.

**Independent Test**: Disconnect the sync worker, execute concurrent local walk-in transactions/uploads on `:3001` and cloud online transactions/uploads on `:3000`, reconnect the worker, and confirm 100% deterministic convergence, SHA-256 blob verification, zero OR collisions, and conflict visibility in `/admin/sync`.

### Tests for User Story 2 âš ï¸

- [X] T029 [P] [US2] Write unit tests for HMAC-SHA256 sync request signing/replay-window checks (300s skew) and deterministic conflict resolution rules (append-only merge, local slot-lock precedence, terminal status precedence, version LWW) in `tests/unit/sync-protocol.test.ts`
- [X] T030 [P] [US2] Write dual-PostgreSQL integration tests simulating an offline outage between `local` and `cloud` databases: push/pull batching, mid-sync interruption & idempotent replay via `sync_inbox_applied`, zero echo loops, `LOC-` vs `WEB-` OR merge, and `sync_conflicts` logging in `tests/integration/dual-node-sync.test.ts`

### Implementation for User Story 2

- [X] T031 [P] [US2] Implement HMAC-SHA256 node-to-node request signer/verifier (`X-Sync-Node-Id`, `X-Sync-Timestamp`, `X-Sync-Schema-Version`, `X-Sync-Signature`) per `contracts/sync-protocol.md` Â§1 in `src/lib/sync/hmac.ts`
- [X] T032 [US2] Implement idempotent remote event applier and deterministic conflict resolver covering foundational (`staff_users`, `funds`, `audit_logs`, `document_attachments`, `notification_outbox`) and finance entities (enforcing `sync_inbox_applied` deduplication, `skipOutbox`, schema-version tolerance for unknown keys, GiST collision capture into `sync_conflicts`, and terminal-state precedence) per `contracts/sync-protocol.md` Â§2â€“4 in `src/lib/sync/applier.ts` and `src/lib/sync/conflicts.ts`
- [X] T033 [US2] Implement Cloud sync receiver endpoints (`POST /api/sync/push`, `GET /api/sync/pull`, `POST /api/sync/blobs/presign`, `POST /api/sync/blobs/ack`) per `contracts/sync-protocol.md` Â§2â€“5 in `src/app/api/sync/push/route.ts`, `src/app/api/sync/pull/route.ts`, `src/app/api/sync/blobs/presign/route.ts`, and `src/app/api/sync/blobs/ack/route.ts`
- [X] T034 [US2] Implement Local Parish Office background sync worker (outbound push/pull outbox cursor loop updating `sync_checkpoints`, SHA-256 verified encrypted blob upload/download loop updating `document_attachments.local_synced_at` and `document_attachments.cloud_synced_at`, exponential backoff on outage, and on-demand trigger support) in `src/lib/sync/engine.ts` and `src/worker/sync-worker.ts`
- [X] T035 [US2] Implement Admin Sync Monitor API routes (`GET /api/admin/sync/status`, `POST /api/admin/sync/trigger`, `POST /api/admin/sync/conflicts/[id]/resolve`) and Sync Monitor dashboard UI (last synced time, pending outbox/blob counts, manual "Sync Now" button, and conflict review table) in `src/app/api/admin/sync/status/route.ts`, `src/app/api/admin/sync/trigger/route.ts`, `src/app/api/admin/sync/conflicts/[id]/resolve/route.ts`, and `src/app/admin/sync/page.tsx`

**Checkpoint**: User Stories 1 and 2 work end-to-end across simulated online and offline parish office operations.

---

## Phase 5: User Story 3 - Sacramental Bookings, Requirement Uploads & Certificates (Priority: P2)

**Goal**: Provide accountless sacramental booking & certificate-copy intake (Baptism, Marriage, Confirmation, Funeral, Anointing) with AES-256-GCM encrypted requirement uploads, staff approval with GiST double-booking protection, canonical sacramental registers, and QR-verified printable Sacramental Certificate PDFs.

**Independent Test**: Submit an online Baptism request with a confidential PSA PDF, look up status via tracking code without exposing files, approve and lock venue/celebrant slot in Admin Portal (verifying overlapping slot returns `409 Conflict`), record register entry, issue and QR-verify a Baptismal Certificate PDF, and test revocation.

### Tests for User Story 3 âš ï¸

- [X] T036 [P] [US3] Write PostgreSQL integration tests verifying cloud sacramental requests always enter `PENDING_APPROVAL` with `confirmed_slot = NULL`, GiST exclusion constraints reject overlapping venue or celebrant slots with `409`, confidential attachments are encrypted at rest and RBAC-gated, and certificate QR verification reflects `VALID` vs `REVOKED` in `tests/integration/sacraments.test.ts`

### Implementation for User Story 3

- [X] T037 [P] [US3] Define Drizzle schemas and SQL migration (including `btree_gist` exclusion constraints on venue and celebrant `confirmed_slot` and unique canonical register coordinates; deferring `sacramental_registers.parishioner_id` FK to `0005` per `data-model.md`) for `sacramental_requests`, `sacramental_registers`, and `sacramental_certificates` enforcing all constraints from `data-model.md` (`sacramental_requests.id`, `sacramental_requests.tracking_code`, `sacramental_requests.request_kind`, `sacramental_requests.sacrament_type`, `sacramental_requests.status`, `sacramental_requests.applicant_name`, `sacramental_requests.applicant_phone`, `sacramental_requests.subject_details`, `sacramental_requests.confirmed_slot`, `sacramental_requests.venue_id`, `sacramental_requests.celebrant_id`, `sacramental_requests.stipend_centavos`, `sacramental_requests.official_receipt_id`, `sacramental_requests.reviewed_by`, `sacramental_requests.version`, `sacramental_requests.origin_node`, `sacramental_requests.updated_at`, `sacramental_requests.created_at`; `sacramental_registers.id`, `sacramental_registers.sacrament_type`, `sacramental_registers.book_number`, `sacramental_registers.page_number`, `sacramental_registers.line_number`, `sacramental_registers.sacrament_date`, `sacramental_registers.subject_full_name`, `sacramental_registers.celebrant_name`, `sacramental_registers.canonical_data`, `sacramental_registers.request_id`, `sacramental_registers.parishioner_id`, `sacramental_registers.recorded_by`, `sacramental_registers.origin_node`, `sacramental_registers.created_at`; `sacramental_certificates.id`, `sacramental_certificates.certificate_number`, `sacramental_certificates.verification_token`, `sacramental_certificates.register_id`, `sacramental_certificates.purpose`, `sacramental_certificates.issued_by`, `sacramental_certificates.issued_at`, `sacramental_certificates.status`, `sacramental_certificates.revoked_by`, `sacramental_certificates.origin_node`) in `src/db/schema/sacraments.ts` and `src/db/migrations/0003_sacraments.sql`
- [X] T038 [P] [US3] Implement Sacramental Certificate PDF generator (`pdf-lib` + `qrcode`, allocating gapless `CLOC-`/`CWEB-` numbers via `document_sequences('CERT', ...)`) and extend `/api/public/verify/[token]` + `/api/public/track/[trackingCode]` + sync applier to handle sacramental entities in `src/lib/pdf/sacramental-certificate.ts`, `src/lib/sacraments/service.ts`, and `src/lib/sync/applier.ts`
- [X] T039 [US3] Implement public sacramental request endpoint (`POST /api/public/sacraments/requests` with `CONFIDENTIAL` AES-256-GCM multipart upload) per `contracts/public-api.md` Â§3 in `src/app/api/public/sacraments/requests/route.ts`
- [X] T040 [US3] Implement Admin sacramental APIs (`GET/PATCH /api/admin/sacraments/requests`, `/api/admin/sacraments/requests/[id]`, `POST/GET /api/admin/sacraments/registers`, `POST /api/admin/sacraments/certificates`, `GET /api/admin/sacraments/certificates/[id]/pdf`, `POST /api/admin/sacraments/certificates/[id]/revoke`, and RBAC-gated decrypted download `GET /api/admin/documents/[id]/download`) per `contracts/admin-api.md` Â§4â€“5 in `src/app/api/admin/sacraments/` and `src/app/api/admin/documents/[id]/download/route.ts`
- [X] T041 [P] [US3] Build public Sacramental Request & Certificate Copy forms (`/sacraments`, with dynamic requirement checklists per sacrament and upload validation) in `src/app/(public)/sacraments/page.tsx` and `src/components/sacraments/`
- [X] T042 [P] [US3] Build Admin Sacramental Queue, Slot Approval & Conflict Alert dialog, Canonical Register search/entry, and Certificate Issuance/Revocation UI in `src/app/admin/sacraments/page.tsx` and `src/app/admin/sacraments/registers/page.tsx`

**Checkpoint**: User Story 3 is independently functional, synced across local/cloud, and enforces zero double-booking + encrypted document privacy.

---

## Phase 6: User Story 4 - Mass Intentions, Schedules & Live Streaming Hub (Priority: P2)

**Goal**: Provide Mass schedule display, YouTube Live / Facebook Live embedded live-stream hub with site-wide "Live Now" indicator, archived Mass recordings, online/walk-in Mass intention submission with optional stipends, and printable celebrant intention sheets.

**Independent Test**: Activate a YouTube Live session in Admin Portal (confirming non-allowlisted URLs are rejected), open `/live` to verify live embed + quick-donate + intention form, submit a Mass intention with stipend, print the celebrant intention sheet PDF, and archive the finished broadcast.

### Tests for User Story 4 âš ï¸

- [X] T043 [P] [US4] Write unit tests for strict YouTube/Facebook Live URL parsing & XSS/iframe allowlist rejection plus integration tests for Mass intention confirmation and per-Mass celebrant sheet grouping in `tests/unit/livestream.test.ts` and `tests/integration/masses.test.ts`

### Implementation for User Story 4

- [X] T044 [P] [US4] Define Drizzle schemas and SQL migration (also attaching the deferred FK `mass_offertory_counts.mass_schedule_id -> mass_schedules(id)`) for `mass_schedules`, `mass_intentions`, and `livestream_sessions` enforcing all constraints from `data-model.md` (`mass_schedules.id`, `mass_schedules.title`, `mass_schedules.day_of_week`, `mass_schedules.start_time_pht`, `mass_schedules.language`, `mass_schedules.is_livestreamed`, `mass_schedules.is_active`, `mass_schedules.origin_node`, `mass_schedules.updated_at`; `mass_intentions.id`, `mass_intentions.tracking_code`, `mass_intentions.mass_schedule_id`, `mass_intentions.target_mass_date`, `mass_intentions.target_mass_time`, `mass_intentions.intention_type`, `mass_intentions.offered_for`, `mass_intentions.requested_by_name`, `mass_intentions.stipend_centavos`, `mass_intentions.donation_id`, `mass_intentions.status`, `mass_intentions.approved_by`, `mass_intentions.origin_node`, `mass_intentions.updated_at`, `mass_intentions.created_at`; `livestream_sessions.id`, `livestream_sessions.title`, `livestream_sessions.platform`, `livestream_sessions.source_url`, `livestream_sessions.embed_url`, `livestream_sessions.mass_schedule_id`, `livestream_sessions.scheduled_start_at`, `livestream_sessions.status`, `livestream_sessions.published_by`, `livestream_sessions.origin_node`, `livestream_sessions.updated_at`) in `src/db/schema/masses.ts` and `src/db/migrations/0004_masses_and_livestream.sql`
- [X] T045 [P] [US4] Implement strict YouTube Live / Facebook Live URL parser & embed sanitizer and printable Celebrant Mass Intention Sheet PDF generator (`pdf-lib`) in `src/lib/livestream/embed.ts` and `src/lib/pdf/mass-intention-sheet.ts`
- [X] T046 [US4] Implement public Mass & Live Stream APIs (`GET /api/public/masses/schedules`, `GET /api/public/livestream`, `POST /api/public/mass-intentions`) and wire Mass entities into `/api/public/track/[trackingCode]` and `src/lib/sync/applier.ts` in `src/app/api/public/masses/schedules/route.ts`, `src/app/api/public/livestream/route.ts`, and `src/app/api/public/mass-intentions/route.ts`
- [X] T047 [US4] Implement Admin Mass Schedule, Intention Approval, Printable Celebrant Sheet (`GET /api/admin/mass-intentions/sheet`), and Live Stream Control (`POST/PATCH /api/admin/livestreams`) APIs per `contracts/admin-api.md` Â§4 in `src/app/api/admin/masses/` and `src/app/api/admin/livestreams/`
- [X] T048 [P] [US4] Build public Homepage (`/` with live-now banner & Mass times), Live Streaming Hub (`/live` with responsive embed, Mass archive, live Mass intention form, and Quick-Donate drawer), and Mass Schedules/Intentions page (`/masses`) in `src/app/(public)/page.tsx`, `src/app/(public)/live/page.tsx`, and `src/app/(public)/masses/page.tsx`
- [X] T049 [P] [US4] Build Admin Mass Schedules & Intention Sheet Print UI and Live Stream Control & Archive UI in `src/app/admin/masses/page.tsx` and `src/app/admin/livestreams/page.tsx`

**Checkpoint**: User Story 4 is independently functional with zero self-hosted video bandwidth cost and full Mass intention management.

---

## Phase 7: User Story 6 - Admin Portal, Role-Based Access, Financial Reporting & Audit Trail (Priority: P2)

**Goal**: Complete financial accountability and governance across all 5 staff roles: Official Receipt voiding with reversing ledger entries, parish expense recording, reconciled PHP financial reports (JSON/CSV/PDF in `Asia/Manila`), staff user management, and an immutable audit log viewer.

**Independent Test**: Verify each of the 5 RBAC roles against restricted endpoints (confirming `403 Forbidden` for unauthorized actions), void an Official Receipt with a mandatory reason, record a parish expense, generate a fund/channel financial report reconciling to the exact centavo, and inspect the resulting `audit_logs`.

### Tests for User Story 6 âš ï¸

- [X] T050 [P] [US6] Write integration tests covering Official Receipt voiding (original preserved as `VOIDED`, DB-level `DELETE` rejected on `official_receipts`/`receipt_voids`/`ledger_entries`/`audit_logs`, reversing `ledger_entries` row posted, QR verify returns `VOIDED`), expense recording, PHT date-range financial report reconciliation to exact centavos, and 5-role RBAC enforcement across admin routes in `tests/integration/finance-rbac-audit.test.ts`

### Implementation for User Story 6

- [X] T051 [US6] Implement Official Receipt void service (`receipt_voids` + `VOID_REVERSAL` `ledger_entries` + `audit_logs` + `sync_outbox`), parish expense recording service, and PHT-grouped financial reporting service (JSON, CSV, and `pdf-lib` summary PDF) in `src/lib/finance/voids.ts`, `src/lib/finance/reports.ts`, and `src/lib/pdf/financial-report.ts`
- [X] T052 [US6] Implement Admin Finance, Staff Management & Audit APIs (`POST /api/admin/receipts/[id]/void`, `POST /api/admin/ledger/expenses`, `GET /api/admin/reports/financial`, `GET/POST/PATCH /api/admin/staff`, `GET /api/admin/audit-logs`) enforcing RBAC per `contracts/admin-api.md` Â§1, Â§3, Â§5 in `src/app/api/admin/receipts/[id]/void/route.ts`, `src/app/api/admin/ledger/expenses/route.ts`, `src/app/api/admin/reports/financial/route.ts`, `src/app/api/admin/staff/route.ts`, and `src/app/api/admin/audit-logs/route.ts`
- [X] T053 [P] [US6] Build Role-Aware Admin Dashboard (`/admin`), Finance & Reports Console (`/admin/finance`: void receipt modal with mandatory reason, expense entry, date/fund/channel report viewer + CSV/PDF export), Staff User Manager (`/admin/staff`), and Immutable Audit Log Viewer (`/admin/audit`) in `src/app/admin/page.tsx`, `src/app/admin/finance/page.tsx`, `src/app/admin/staff/page.tsx`, and `src/app/admin/audit/page.tsx`

**Checkpoint**: User Story 6 delivers full parish financial controls, 5-role RBAC governance, and immutable audit visibility.

---

## Phase 8: User Story 5 - Facility Reservations, Parish Events & Parishioner/Ministry Registry (Priority: P3)

**Goal**: Complete the all-in-one parish platform with hall/chapel reservation requests, GiST non-overlapping reservation approval, public parish events calendar, and a searchable Parishioner, Family & Ministry Registry scoped appropriately for `MINISTRY_LEAD` users.

**Independent Test**: Create a family household and link parishioners to a ministry, submit a public hall reservation (`PENDING_APPROVAL`), approve it in Admin Portal (confirming overlapping reservation returns `409 Conflict`), verify `MINISTRY_LEAD` can only manage their assigned ministry, and publish a parish event to the public calendar.

### Tests for User Story 5 âš ï¸

- [X] T054 [P] [US5] Write PostgreSQL integration tests verifying `facility_reservations` GiST non-overlapping slot constraint, `PENDING_APPROVAL` default on cloud submissions, `ministry_memberships` uniqueness, and `MINISTRY_LEAD` scope isolation in `tests/integration/facilities-registry.test.ts`

### Implementation for User Story 5

- [X] T055 [P] [US5] Define Drizzle schemas and SQL migration (including `btree_gist` exclusion constraint on `facility_reservations.confirmed_slot`, and attaching deferred FKs `pledges.parishioner_id`, `donations.parishioner_id`, `sacramental_registers.parishioner_id -> parishioners(id)`) for `facility_reservations`, `parish_events`, `families`, `parishioners`, and `ministry_memberships` enforcing all constraints from `data-model.md` (`facility_reservations.id`, `facility_reservations.tracking_code`, `facility_reservations.facility_id`, `facility_reservations.ministry_id`, `facility_reservations.requester_name`, `facility_reservations.requester_phone`, `facility_reservations.purpose`, `facility_reservations.requested_slot`, `facility_reservations.confirmed_slot`, `facility_reservations.status`, `facility_reservations.official_receipt_id`, `facility_reservations.reviewed_by`, `facility_reservations.version`, `facility_reservations.origin_node`, `facility_reservations.updated_at`, `facility_reservations.created_at`; `parish_events.id`, `parish_events.title`, `parish_events.description`, `parish_events.starts_at`, `parish_events.ends_at`, `parish_events.facility_id`, `parish_events.ministry_id`, `parish_events.is_public`, `parish_events.published_by`, `parish_events.origin_node`, `parish_events.updated_at`; `families.id`, `families.family_name`, `families.origin_node`, `families.updated_at`, `families.created_at`; `parishioners.id`, `parishioners.family_id`, `parishioners.first_name`, `parishioners.last_name`, `parishioners.is_active`, `parishioners.origin_node`, `parishioners.updated_at`, `parishioners.created_at`; `ministry_memberships.id`, `ministry_memberships.ministry_id`, `ministry_memberships.parishioner_id`, `ministry_memberships.status`, `ministry_memberships.origin_node`, `ministry_memberships.updated_at`) in `src/db/schema/facilities-registry.ts` and `src/db/migrations/0005_facilities_and_registry.sql`
- [X] T056 [US5] Implement public Facilities & Events APIs (`GET /api/public/facilities`, `POST /api/public/facilities/reservations`) and extend `/api/public/track/[trackingCode]` and `src/lib/sync/applier.ts` for facility/event/registry sync in `src/app/api/public/facilities/route.ts` and `src/app/api/public/facilities/reservations/route.ts`
- [X] T057 [US5] Implement Admin Facilities, Events, Families, Parishioners & Ministries APIs (`GET/POST/PATCH /api/admin/facilities`, `/api/admin/facilities/reservations/[id]`, `/api/admin/events`, `/api/admin/families`, `/api/admin/parishioners`, `/api/admin/ministries`) with `MINISTRY_LEAD` scoping and `409 Conflict` overlap handling per `contracts/admin-api.md` Â§5 in `src/app/api/admin/facilities/`, `src/app/api/admin/events/`, and `src/app/api/admin/registry/`
- [X] T058 [P] [US5] Build public Parish Events Calendar & Facility Reservation Request UI (`/facilities`) in `src/app/(public)/facilities/page.tsx`
- [X] T059 [P] [US5] Build Admin Facilities/Events Calendar & Reservation Approval UI (`/admin/facilities`) and Parishioner, Family & Ministry Registry UI (`/admin/registry`) in `src/app/admin/facilities/page.tsx` and `src/app/admin/registry/page.tsx`

**Checkpoint**: All 6 User Stories are independently implemented, synced, and verified.

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: Hardening, rate limiting, end-to-end Playwright suite across all `quickstart.md` scenarios, and parish office deployment readiness.

- [X] T060 [P] Add IP rate-limiting middleware on public write, tracking (`/api/public/track/*`), QR verification (`/api/public/verify/*`), and login endpoints plus security headers (`CSP` allowing only allowlisted YouTube/Facebook iframes, `X-Frame-Options`, `X-Content-Type-Options`) in `src/middleware.ts` and `src/lib/rate-limit.ts`
- [X] T061 [P] Add end-to-end Playwright test suite covering all 5 `quickstart.md` validation scenarios (Scenario A giving/offertory/reconciliation, Scenario B offline outage & bidirectional sync, Scenario C QR verify/void/revoke, Scenario D live stream hub & intention sheet, Scenario E RBAC & RA 10173 privacy) in `tests/e2e/parish-platform.spec.ts`
- [X] T062 [P] Document Parish Office local node installation, receipt printer setup, backup/restore procedure, and `.env` key rotation runbook in `docs/local-office-setup.md`
- [X] T063 Run full verification gates (`pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm test:integration`, `pnpm test:e2e`) and execute `specs/001-parish-management-platform/quickstart.md` dual-node smoke validation

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: No dependencies â€” starts immediately.
- **Phase 2 (Foundational)**: Depends on Phase 1 â€” **BLOCKS** all user story phases (`Phase 3`â€“`Phase 8`).
- **Phase 3 (US1 - P1 MVP)**: Depends on Phase 2.
- **Phase 4 (US2 - P1 Sync)**: Depends on Phase 2 (and validates against US1 entities for full end-to-end offline giving replay).
- **Phase 5 (US3 - P2 Sacraments)**, **Phase 6 (US4 - P2 Masses/Live)**, **Phase 7 (US6 - P2 Finance/RBAC/Audit)**: Depend on Phase 2 (and integrate with US1 receipts/ledger + US2 sync applier); can run in parallel once Phase 3â€“4 core contracts are in place.
- **Phase 8 (US5 - P3 Facilities & Registry)**: Depends on Phase 2 (uses foundational `facilities` and `ministries` tables); can also run in parallel with P2 stories.
- **Phase 9 (Polish & E2E Validation)**: Depends on completion of all targeted user stories.

### Parallel Execution Examples

```bash
# Phase 2 parallel foundation wave (after T006):
T007 (time/ids/verify-token) | T008 (auth/base schemas) | T009 (sync/doc/notif schemas) | T011 (Argon2id/RBAC) | T012 (S3/MinIO + AES-GCM) | T013 (email outbox)

# Phase 3 (US1 - MVP) parallel wave:
T018 (finance unit tests) | T019 (giving integration tests)
T020 (finance Drizzle schema) | T021 (centavos/OR/ledger) | T022 (PayMongo/Xendit) | T023 (OR PDF + QR)
T027 (public /give UI) | T028 (admin walk-in & offertory UI)

# Post-P1 parallel story streams (with multiple developers/agents):
Stream A: Phase 5 (US3 Sacraments & Certificates)
Stream B: Phase 6 (US4 Mass Intentions & Live Streaming)
Stream C: Phase 7 (US6 Finance Reports, Voids & Audit UI)
Stream D: Phase 8 (US5 Facilities, Events & Parishioner Registry)
```

---

## Implementation Strategy

### MVP First (Phases 1â€“4: US1 + US2)
1. Complete **Phase 1 (Setup)** and **Phase 2 (Foundational)**.
2. Complete **Phase 3 (US1 â€” Multi-Channel Giving, Offertory & QR Receipts)** â†’ validate Scenario A.
3. Complete **Phase 4 (US2 â€” Offline Parish Office & Bidirectional Sync)** â†’ validate offline cash giving + cloud sync convergence.
4. **STOP & VALIDATE**: At this milestone, the parish already has a deployable, offline-capable giving & Official Receipt platform.

### Incremental Delivery (Phases 5â€“9)
1. Add **US3 (Sacraments & Certificates)** â†’ verify GiST slot locks, encrypted PSA uploads, and QR certificates.
2. Add **US4 (Mass Intentions & Live Streaming)** â†’ verify YouTube/FB embed hub and printable celebrant sheets.
3. Add **US6 (Finance Reports, Voids & Audit Trail)** â†’ verify monthly PHT reconciliation and 5-role RBAC.
4. Add **US5 (Facilities, Events & Parishioner/Ministry Registry)** â†’ complete full parish operations scope.
5. Finish with **Phase 9 (Rate Limiting, Security Headers & Playwright E2E Suite)**.
