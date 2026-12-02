# Implementation Plan: SPBP Parish Management Platform

**Branch**: `001-parish-management-platform` | **Date**: 2026-11-30 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-parish-management-platform/spec.md`

## Summary

Build an all-in-one, offline-capable parish web platform and Admin Portal for SPBP covering multi-channel giving and walk-in cash/offertory accounting in PHP, sacramental bookings/registers/QR-verified certificates, Mass schedules/intentions, zero-bandwidth YouTube/Facebook Live streaming, facility reservations, events, and a parishioner/ministry registry. The exact same **Next.js (App Router, TypeScript) + PostgreSQL 16 + S3-compatible object storage (MinIO locally, S3/R2 in cloud)** application deploys to both the cloud website and a local parish office Docker node, synchronizing deterministically via a local-initiated transactional outbox worker and asynchronous AES-256-GCM encrypted blob replication.

## Technical Context

**Language/Version**: TypeScript 5.x on Node.js 22 LTS  
**Primary Dependencies**: Next.js 15 (App Router, React 19), Tailwind CSS, Drizzle ORM + `pg`, Zod, `@node-rs/argon2`, `@aws-sdk/client-s3`, `pdf-lib`, `qrcode`, `date-fns` (`Asia/Manila`), PayMongo SDK/HTTP adapter (pluggable Xendit adapter), Resend/Nodemailer email adapter  
**Storage**: PostgreSQL 16 (with `btree_gist` extension) on both cloud and local Docker node; MinIO (local office) & Cloudflare R2 / AWS S3 (cloud) for file attachments  
**Testing**: Vitest (unit + dual-PostgreSQL sync/concurrency integration tests), Playwright (end-to-end UI, offline simulation & RBAC tests)  
**Target Platform**: Cloud Linux container (public website + admin + sync receiver) & Local Parish Office Docker Compose host (Windows/Linux mini-PC running offline app + local DB + MinIO + sync worker)  
**Project Type**: Full-stack web application + co-located background sync/notification worker (single TypeScript repository)  
**Performance Goals**: Online donation/intention checkout <2 min user completion (SC-001); walk-in cash OR PDF render <150ms server-side (<45s total counter workflow, SC-002); QR verification <3s (SC-006); 500-record offline sync <2 min (SC-003)  
**Constraints**: Full offline parish office continuity across multi-day outages; 0% double-booked confirmed slots; gapless origin-prefixed OR numbering (`LOC-` / `WEB-`); exact integer centavo PHP math; AES-256-GCM encryption at rest for RA 10173 confidential docs; zero self-hosted video bandwidth; strict 5-role RBAC  
**Scale/Scope**: Single parish (up to ~20,000 parishioners, ~20–50 concurrent staff/ministry users, ~1,000–5,000 concurrent Sunday live-stream viewers via YouTube/Facebook embeds, ~500 daily transactions peak)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle / Gate | Pre-Research Status | Post-Design Status | Verification in Design Artifacts |
| --- | :---: | :---: | --- |
| **I. Offline-First & Deterministic Synchronization** | PASS | PASS | Identical Next.js + PG16 schema on local & cloud; UUIDv7 + `origin_node` + atomic `sync_outbox` + idempotent `sync_inbox_applied`; local-initiated HTTPS push/pull + async SHA-256 blob sync (`research.md` §2–3, `contracts/sync-protocol.md`). |
| **II. Zero-Conflict Booking & Gapless Receipt Integrity** | PASS | PASS | Cloud bookings forced to `PENDING_APPROVAL` with `confirmed_slot = NULL`; PostgreSQL `EXCLUDE USING gist` blocks overlapping confirmed slots; locked `document_sequences` guarantees gapless `LOC-`/`WEB-` ORs and `CLOC-`/`CWEB-` certificates; append-only `receipt_voids` + `ledger_entries` (`data-model.md` §3–4). |
| **III. Financial Transparency & Multi-Channel Giving** | PASS | PASS | All currency stored in `BIGINT` integer PHP centavos; unified `ledger_entries` reconciles PayMongo/Xendit, manual bank transfer proofs, walk-in cash, denomination-validated Mass offertory counts, and pledges; `pdf-lib` + `qrcode` QR-verified PDFs (`data-model.md` §3, `contracts/public-api.md`). |
| **IV. Privacy, Security & RBAC (RA 10173)** | PASS | PASS | Accountless public UX with 80+ bit tracking codes; database-backed Argon2id staff sessions (works offline) enforcing 5-role RBAC matrix; AES-256-GCM envelope encryption for `CONFIDENTIAL` files in MinIO & S3/R2; immutable `audit_logs` (`contracts/admin-api.md`, `data-model.md` §2, §7). |
| **V. Zero-Bandwidth Live Streaming & Mobile UX** | PASS | PASS | Server-allowlisted YouTube Live & Facebook Live embeds only (`livestream_sessions`), live indicator, Mass archive, live intention + quick-donate hub (`research.md` §9, `contracts/public-api.md` §2). |
| **VI. Simplicity, Testability & Spec-Driven Delivery** | PASS | PASS | Strictly uses Next.js, PostgreSQL, and S3/MinIO—zero extra brokers/queues; dual-DB Vitest sync replay + Playwright E2E validation plan (`quickstart.md` §3–4). |
| **Technical & Workflow Constraints** | PASS | PASS | UTC storage with explicit `Asia/Manila` (`UTC+8`) business dates; backward-compatible additive migrations + `schemaVersion` in outbox (`contracts/sync-protocol.md` §6). |

**Gate Verdict**: **ALL GATES PASS — Zero Constitution Violations.**

## Project Structure

### Documentation (this feature)

```text
specs/001-parish-management-platform/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 architectural decisions
├── data-model.md        # Phase 1 PostgreSQL schema, constraints & state machines
├── quickstart.md        # Phase 1 dual-node setup & E2E validation scenarios
├── contracts/
│   ├── public-api.md    # Public accountless endpoints, payment webhooks & QR verify
│   ├── admin-api.md     # Staff Admin Portal endpoints & 5-role RBAC matrix
│   └── sync-protocol.md # Local <-> Cloud outbox push/pull & async blob sync contract
└── tasks.md             # Phase 2 output (/speckit-tasks command - not created here)
```

### Source Code (repository root)

```text
src/
├── app/
│   ├── (public)/                      # Public mobile-first parish website (no login)
│   │   ├── page.tsx                   # Home (Live Now banner, Mass times, quick links)
│   │   ├── give/page.tsx              # Online giving, fund picker, bank proof, pledges
│   │   ├── live/page.tsx              # Embedded YouTube/FB Live, archive, live intentions & quick-donate
│   │   ├── masses/page.tsx            # Mass schedule & intention request form
│   │   ├── sacraments/page.tsx        # Sacrament booking & certificate copy request forms
│   │   ├── facilities/page.tsx        # Public events calendar & hall reservation request
│   │   ├── track/page.tsx             # Tracking code status lookup & receipt PDF download
│   │   └── verify/[token]/page.tsx    # Public QR verification page for ORs & certificates
│   ├── admin/                         # Staff Admin Portal (RBAC-protected)
│   │   ├── login/page.tsx
│   │   ├── page.tsx                   # Role-aware dashboard + sync status badge
│   │   ├── giving/                    # Walk-in cash OR, bank proof review, pledges
│   │   ├── offertory/                 # Mass offertory denomination counter
│   │   ├── finance/                   # Expenses, receipt voids, financial reports
│   │   ├── sacraments/                # Request queue, calendar locks, registers, cert PDFs
│   │   ├── masses/                    # Schedules, intentions approval, printable celebrant sheets
│   │   ├── livestreams/               # YouTube/FB embed controls & archive manager
│   │   ├── facilities/                # Hall reservations & parish events
│   │   ├── registry/                  # Families, parishioners & ministries directory
│   │   ├── audit/                     # Immutable audit log viewer
│   │   └── sync/                      # Sync monitor, manual trigger & conflict review
│   └── api/
│       ├── public/                    # Accountless public API routes
│       ├── webhooks/payments/         # PayMongo / Xendit signed webhook handlers
│       ├── admin/                     # RBAC-protected admin API routes
│       └── sync/                      # HMAC-authenticated Cloud sync receiver endpoints
├── db/
│   ├── index.ts                       # PostgreSQL pool & Drizzle client
│   ├── schema/                        # Modular Drizzle tables (sync, auth, finance, sacraments, masses, registry, docs)
│   ├── migrations/                    # Sync-safe additive SQL migrations
│   └── seed.ts                        # Initial funds, facilities, Mass schedules & Super Admin
├── lib/
│   ├── auth/                          # Argon2id hashing, DB sessions, 5-role RBAC policy engine
│   ├── sync/                          # Outbox writer, idempotent applier, conflict resolver, HMAC signer
│   ├── storage/                       # S3/MinIO client, magic-byte validator, AES-256-GCM envelope crypto
│   ├── finance/                       # Centavo math, denomination validator, gapless OR allocator, ledger poster
│   ├── payments/                      # PaymentGateway interface + PayMongo & Xendit adapters
│   ├── pdf/                           # pdf-lib Official Receipt, Sacramental Certificate & Intention Sheet generators + QR
│   ├── notifications/                 # Notification outbox enqueue + Email (Resend/SMTP) + future SMS interface
│   ├── livestream/                    # Strict YouTube/Facebook URL parser & embed allowlist
│   └── time.ts                        # Asia/Manila (UTC+8) date/fiscal-year helpers
├── components/                        # Shared public & admin UI components
└── worker/
    ├── sync-worker.ts                 # Local office daemon: DB outbox push/pull + async blob sync loop
    └── notification-worker.ts         # Outbox email delivery worker with exponential backoff

docker/
├── Dockerfile                         # Multi-stage image for Next.js app & worker entrypoints
├── docker-compose.local-office.yml    # Production Parish Office stack (App + PG16 + MinIO + Sync Worker)
└── docker-compose.dev.yml             # Dual-node Cloud + Local + Mailpit dev/testing stack

tests/
├── unit/                              # Centavo math, RBAC, AES-GCM crypto, livestream sanitizer, QR tokens
├── integration/                       # Dual-DB sync replay, GiST double-booking prevention, gapless OR, webhook idempotency
└── e2e/                               # Playwright end-to-end public, admin & offline-sync flows
```

**Structure Decision**: Single Next.js App Router TypeScript monorepo with co-located `src/worker/` entrypoints sharing `src/db/` and `src/lib/`. This guarantees the exact same domain rules, Drizzle schema, validation schemas, and encryption logic execute identically on the cloud web server, the local parish office web server, and the local sync worker with zero code duplication.

## Complexity Tracking

> No Constitution violations were detected. All capabilities are delivered strictly within Next.js, PostgreSQL 16, and S3-compatible object storage (MinIO/R2/S3).
