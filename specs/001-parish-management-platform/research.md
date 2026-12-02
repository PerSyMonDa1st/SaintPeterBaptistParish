# Phase 0 Technical Research: SPBP Parish Management Platform

**Feature**: `001-parish-management-platform`  
**Date**: 2026-11-30  
**Constitution Reference**: `.specify/memory/constitution.md` (v1.0.0)

This document resolves all architectural and technology decisions required for Phase 1 design, keeping the stack minimal (Next.js, PostgreSQL, S3-compatible object storage) in strict compliance with Principle VI (Simplicity, Testability & Spec-Driven Delivery).

---

## 1. ORM, Migrations & PostgreSQL Access

- **Decision**: **Drizzle ORM** (`drizzle-orm` + `drizzle-kit`) over `pg` (node-postgres) targeting **PostgreSQL 16**.
- **Rationale**:
  - Lightweight pure-TypeScript runtime with zero binary query engine overhead (ideal for modest Windows/Linux mini-PCs in a parish office).
  - First-class SQL control for PostgreSQL-native guarantees needed by this platform: transactional `SELECT ... FOR UPDATE` row locking for gapless Official Receipt numbering (`LOC-` / `WEB-`), `btree_gist` exclusion constraints to prevent overlapping facility/sacrament slots, and atomic domain + outbox writes in a single transaction.
  - Explicit SQL migration files make it straightforward to enforce backward-compatible, sync-safe migrations across local and cloud nodes.
- **Alternatives Considered**:
  - *Prisma*: Heavier runtime engine and less ergonomic for PostgreSQL `EXCLUDE USING gist` constraints and custom transactional outbox locking.
  - *Raw `pg` / Kysely*: Higher boilerplate across 15+ parish domain tables without Drizzle's schema-driven migration tooling.

---

## 2. Offline-First Bidirectional Sync Architecture

- **Decision**: **Local-Initiated Pull/Push Transactional Outbox Sync** using UUIDv7 primary keys, origin metadata (`local` | `cloud`), monotonic per-node outbox sequence numbers (`sync_outbox`), and a lightweight Node/TypeScript sync worker container running alongside the local parish office app.
- **Rationale**:
  - **NAT / Firewall Reality**: Parish offices typically operate behind ISP CGNAT or dynamic IPs without inbound port forwarding. Having the local node initiate outbound HTTPS connections to the cloud node (`/api/sync/push`, `/api/sync/pull`, `/api/sync/blobs/*`) works reliably on any fiber, DSL, or mobile-hotspot connection.
  - **Deterministic & Idempotent**: Every mutation writes both the domain row(s) and an append-only `sync_outbox` record in one PostgreSQL transaction. Incoming events on the peer node are recorded in `sync_inbox_applied` keyed by `(origin_node, event_id)` inside the apply transaction, so retrying after a mid-sync network drop is 100% idempotent.
  - **Zero-Conflict Guarantees (Constitution Principle II)**:
    - *Append-only financial records* (`donations`, `official_receipts`, `mass_offertory_counts`, `ledger_entries`, `audit_logs`, `sacramental_certificates`) never mutate in place and use origin-prefixed OR series (`LOC-YYYY-NNNNNN` vs `WEB-YYYY-NNNNNN`), making collisions mathematically impossible.
    - *Bookings* (`sacramental_requests`, `mass_intentions`, `facility_reservations`) created on `cloud` always enter as `PENDING_APPROVAL` and never lock slots; confirmed slots are only created/locked by authorized staff. If a concurrent edit occurs on a mutable record (e.g., an online admin and offline local secretary both update the same request's notes or status during an outage), deterministic precedence applies (`CANCELLED`/`VOIDED` > `COMPLETED` > `APPROVED` > `PENDING_APPROVAL`, local walk-in slot lock wins on slot conflict) and writes a `sync_conflicts` review item so nothing is silently lost.
  - **No Extra Infrastructure**: Reuses PostgreSQL tables and Next.js route handlers—no Kafka, RabbitMQ, or third-party sync SaaS required.
- **Alternatives Considered**:
  - *PostgreSQL Logical Replication / BDR*: Fragile over intermittent parish internet, complex conflict resolution, and requires direct TCP/5432 exposure or VPN tunnels.
  - *PowerSync / ElectricSQL*: Adds external sync infrastructure and complicates custom gapless receipt numbering + encrypted blob synchronization.

---

## 3. File Storage, Encryption at Rest (RA 10173) & Blob Sync

- **Decision**: **S3-compatible object storage** (**MinIO** on the local Docker Compose stack, **Cloudflare R2 or AWS S3** on cloud) accessed via `@aws-sdk/client-s3`, with **application-layer AES-256-GCM envelope encryption** for `CONFIDENTIAL` files and **asynchronous checksum-verified blob replication** handled by the local sync worker.
- **Rationale**:
  - Identical code paths on local and cloud via S3 API.
  - Sensitive sacramental uploads (PSA birth/marriage certificates, government IDs) are encrypted with a unique random 256-bit DEK and 96-bit IV wrapped by a server-side KEK (`FILE_ENCRYPTION_KEY`) before hitting MinIO or S3/R2—ensuring true encryption at rest on both local office hardware and cloud storage per Philippine Data Privacy Act (RA 10173).
  - Decoupling blob transfer from DB outbox sync prevents large photo uploads from blocking fast financial/booking sync; `document_attachments` tracks `sha256`, `local_synced_at`, and `cloud_synced_at` so blobs resume cleanly after interruptions.
  - Upload limits & validation: Allowlist `image/jpeg`, `image/png`, `image/webp`, `application/pdf` verified by magic bytes (not just filename), max 10 MB per file.
- **Alternatives Considered**:
  - *PostgreSQL `bytea`*: Bloats database backups, WAL logs, and JSON outbox payloads.
  - *Cloud-only files*: Violates offline requirement when parish office staff scan and attach walk-in sacramental requirements during an outage.

---

## 4. Official Receipt Numbering & Exact PHP Accounting

- **Decision**: Store all amounts in **integer Philippine centavos (`BIGINT`, e.g., `₱150.50` = `15050`)** alongside `currency = 'PHP'`, and generate gapless Official Receipt and Sacramental Certificate numbers via a single locked per-origin sequence table (`document_sequences` keyed by `(sequence_type, origin_node, fiscal_year)`).
- **Rationale**:
  - Integer centavos eliminate all floating-point drift across denomination sums, split fund allocations, gateway fees, and monthly/annual reports.
  - PostgreSQL `SERIAL` / `IDENTITY` sequences can leave gaps on rolled-back transactions. Using `SELECT last_number FROM document_sequences WHERE sequence_type = $1 AND origin_node = $2 AND fiscal_year = $3 FOR UPDATE` inside the issuance transaction guarantees gapless, monotonic numbering (`LOC-2026-000001`, `WEB-2026-000001`, `CLOC-2026-000001`, `CWEB-2026-000001`) while keeping write latency well under 5ms for parish transaction volumes.
  - Voiding a receipt never deletes or renumbers it: `official_receipts.status` moves to `VOIDED` via an append-only `receipt_voids` record + reversing `ledger_entries` row.
- **Alternatives Considered**:
  - *PostgreSQL `SEQUENCE`*: Produces gaps on transaction rollbacks, which causes audit questions during diocesan/finance reviews.
  - *`NUMERIC(12,2)` strings in JS*: Requires `decimal.js` everywhere; integer centavos work natively with JS `number` / `BigInt` safely up to ₱90 trillion.

---

## 5. Payments Integration (Philippines / PHP)

- **Decision**: Pluggable `PaymentGateway` interface with **PayMongo** as the default production adapter (GCash, Maya, QR Ph, Visa/Mastercard via Checkout Sessions + HMAC-SHA256 webhook verification) and a **Xendit** adapter contract, paired with a first-class **Manual Bank Transfer** proof-upload workflow and **Walk-In Cash / Mass Offertory** flows.
- **Rationale**:
  - PayMongo natively supports all requested Philippine online payment rails (GCash, Maya, QR Ph, Cards) in PHP with a single hosted checkout session (zero PCI-DSS cardholder data ever touches the parish server).
  - Webhook idempotency is guaranteed by a unique constraint on `payment_webhook_events(provider, provider_event_id)` inserted inside the same transaction that confirms the donation, generates the `WEB-` Official Receipt, and posts the ledger entry.
- **Alternatives Considered**:
  - *Direct GCash/Maya merchant integrations*: Separate onboarding, KYC, and webhook contracts per wallet; much higher maintenance burden.

---

## 6. Printable PDFs & QR Verification

- **Decision**: Pure-TypeScript server-side PDF generation using **`pdf-lib`** + **`qrcode`** (PNG data URI embedded directly into PDF), backed by HMAC-signed opaque verification tokens served at `/verify/[token]`.
- **Rationale**:
  - Runs identically on cloud serverless/containers and modest local parish office PCs with zero Chromium/Puppeteer memory overhead (~20MB vs ~400MB) and sub-150ms render time, meeting SC-002 (walk-in cash OR printed in <45s).
  - `/verify/[token]` performs a fast indexed lookup and returns authenticity status (`VALID`, `VOIDED`, or `REVOKED`), document number, issue date, and minimal non-sensitive details (no confidential personal data or attached documents).
- **Alternatives Considered**:
  - *Playwright/Puppeteer HTML-to-PDF*: Heavy container footprint and slow startup on local Windows/Linux mini-PCs.

---

## 7. Authentication, Staff RBAC & Public Tracking Codes

- **Decision**:
  - **Public Side**: Accountless by design. Every public submission generates a cryptographically random, human-readable tracking code (e.g., `SPBP-8K4M-9X2P`, 80+ bits of entropy via `crypto.randomBytes`, stored hashed or indexed with rate-limiting on `/api/public/track`).
  - **Admin Portal**: Database-backed HTTP-only secure sessions (`staff_sessions`) with **Argon2id** password hashing (`@node-rs/argon2`), strict CSRF/Origin checks, and centralized server-side RBAC policy middleware enforcing the 5 roles: `SUPER_ADMIN`, `PARISH_PRIEST`, `SECRETARY_STAFF`, `TREASURER_FINANCE`, and `MINISTRY_LEAD`.
- **Rationale**:
  - Database-backed sessions work 100% offline on the local parish office server without external auth dependencies, support instant revocation, and allow the local node to verify staff logins during multi-day internet outages.
- **Alternatives Considered**:
  - *External IdP (Clerk, Auth0, Supabase Auth)*: Breaks offline login on the local parish office node during internet outages.

---

## 8. Notifications (Email Outbox + Extensible SMS Interface)

- **Decision**: Transactional **`notification_outbox`** PostgreSQL table processed by a delivery runner (using **Resend** or **SMTP via Nodemailer** behind a `NotificationProvider` interface, with a typed `SmsChannelAdapter` interface reserved for future Semaphore/Twilio integration).
- **Rationale**:
  - When local staff approves a booking or issues a receipt while offline, the email intent is safely queued in `notification_outbox` and synced to the cloud (where the cloud runner sends it immediately upon sync, or the local runner sends if configured), with deduplication via `(event_type, entity_id, recipient)` so parishioners never receive duplicate emails.
- **Alternatives Considered**:
  - *Fire-and-forget email calls inside HTTP handlers*: Fails silently during offline periods and slows down walk-in counter workflows.

---

## 9. Live Streaming Embeds

- **Decision**: Admin-managed `livestream_sessions` supporting strictly allowlisted **YouTube Live** and **Facebook Live** embed URLs (`youtube-nocookie.com/embed/...`, `facebook.com/plugins/video.php?...`) validated server-side, paired with a public `/live` hub displaying a real-time "Live Now" indicator, archived past Masses, live Mass Intention submission, and a Quick-Donate drawer.
- **Rationale**:
  - Zero self-hosted video transcoding or egress bandwidth cost (Constitution Principle V).
  - Strict URL parsing and allowlist validation prevent arbitrary iframe/XSS injection.

---

## 10. Timezone, Localization & Testing Stack

- **Decision**:
  - All PostgreSQL timestamps stored as `TIMESTAMPTZ` (UTC); all business date grouping (Mass schedules, daily cash cutoffs, monthly financial reports, fiscal year for OR numbers) explicitly computed in **`Asia/Manila` (`UTC+8`)** using `date-fns` + `@date-fns/tz` (or `Intl.DateTimeFormat`).
  - **Testing**: **Vitest** for unit + PostgreSQL integration tests (including a dual-DB `local` ↔ `cloud` sync replay harness) and **Playwright** for end-to-end UI & offline-simulation tests.
- **Rationale**: Ensures financial cutoffs at 11:59 PM PHT never leak into the next UTC day, and directly validates all Constitution Principle VI quality gates.
