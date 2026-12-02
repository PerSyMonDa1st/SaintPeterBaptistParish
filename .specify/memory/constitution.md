<!--
Sync Impact Report:
- Version change: template (unversioned) -> 1.0.0 (initial ratification)
- Modified principles:
  - [PRINCIPLE_1_NAME] -> I. Offline-First & Deterministic Synchronization (NON-NEGOTIABLE)
  - [PRINCIPLE_2_NAME] -> II. Zero-Conflict Booking & Gapless Receipt Integrity (NON-NEGOTIABLE)
  - [PRINCIPLE_3_NAME] -> III. Financial Transparency & Multi-Channel Giving Accuracy
  - [PRINCIPLE_4_NAME] -> IV. Privacy, Security & Role-Based Access Control (RA 10173)
  - [PRINCIPLE_5_NAME] -> V. Zero-Bandwidth Live Streaming & Accessible Public UX
- Added principles:
  - VI. Simplicity, Testability & Spec-Driven Delivery
- Added sections:
  - Technical Stack & Deployment Constraints
  - Development Workflow & Quality Gates
- Removed sections: None
- Follow-up TODOs: None (project name uses workspace identifier "SPBP"; may be updated to full parish name in a PATCH amendment)
-->

# SPBP Parish Platform Constitution

## Core Principles

### I. Offline-First & Deterministic Synchronization (NON-NEGOTIABLE)
The local parish office server and the cloud server MUST run the identical Next.js application
codebase and PostgreSQL database schema so walk-in transactions continue uninterrupted during
internet outages. All mutating domain records MUST carry globally unique identifiers (UUIDv7 or
ULID), origin node metadata (`local` or `cloud`), and append-only outbox/change-log entries so
bidirectional synchronization is idempotent, resumable, and order-safe across arbitrary offline
periods. Uploaded files (sacrament requirements, payment proof screenshots) MUST be stored locally
(disk/MinIO) and in cloud object storage (S3/R2) and synchronized asynchronously alongside database
records without blocking offline office workflows.

### II. Zero-Conflict Booking & Gapless Receipt Integrity (NON-NEGOTIABLE)
All public online bookings and reservations (sacraments, Mass intentions, facility/hall bookings)
MUST enter in `Pending Approval` status and MUST NOT lock parish calendar slots until explicitly
confirmed by authorized parish staff, eliminating offline/online double-booking race conditions.
Official Receipt (OR) numbers MUST be generated from origin-prefixed sequential series (`LOC-` for
local parish office walk-ins, `WEB-` for online cloud transactions) to guarantee collision-free,
gapless audit sequences. Financial entries, donations, Mass offertory counts, and issued Official
Receipts MUST be append-only; corrections MUST be recorded as explicit void or adjustment entries
with actor, timestamp, and reason rather than hard deletes or silent overwrites.

### III. Financial Transparency & Multi-Channel Giving Accuracy
All monetary amounts MUST be stored in Philippine Pesos (PHP) using exact integer minor units
(centavos) or fixed-precision `DECIMAL(12,2)`; floating-point arithmetic is strictly prohibited for
currency. The unified financial ledger MUST accurately reconcile named walk-in cash donations and
stipends (with Official Receipts), anonymous Mass offertory counts (with denomination breakdowns),
fund designations, recurring pledges, automated online payments (GCash, Maya, QR Ph, and Cards via
PayMongo/Xendit), and staff-verified manual bank transfers. Every generated Official Receipt and
Sacramental Certificate PDF MUST embed a QR code backed by a tamper-evident verification token.

### IV. Privacy, Security & Role-Based Access Control (RA 10173)
Public parishioner workflows MUST operate without mandatory user accounts, using unguessable
tracking/reference codes for request status lookup and automated email notifications. Administrative
access MUST enforce least-privilege Role-Based Access Control (RBAC) across `Super Admin`,
`Parish Priest`, `Secretary/Staff`, `Treasurer/Finance`, and `Ministry Lead` roles on both server
endpoints and UI surfaces. Sensitive personal and sacramental files (such as PSA certificates and
government IDs) MUST be encrypted at rest in both local and cloud storage and transmitted over TLS,
aligning with the Philippine Data Privacy Act (RA 10173). All administrative approvals, financial
voids, sync overrides, and certificate issuances MUST write immutable audit log entries.

### V. Zero-Bandwidth Live Streaming & Accessible Public UX
Live streaming MUST integrate via YouTube Live and Facebook Live embeds (OBS-friendly, zero
self-hosted video bandwidth cost) accompanied by a live-status indicator, Mass video archive,
live prayer/intention submission, and quick-donate actions. Public pages and forms MUST be
mobile-first, lightweight, and usable on low-bandwidth Philippine mobile networks.

### VI. Simplicity, Testability & Spec-Driven Delivery
Critical domain invariants—offline-to-online sync replay, booking state transitions, origin-prefixed
receipt generation, financial ledger reconciliation, and RBAC guards—MUST be verified by automated
unit and integration tests before release. Implementations MUST adhere to YAGNI and favor simple,
maintainable patterns; introducing any infrastructure service beyond Next.js, PostgreSQL, and
S3-compatible object storage MUST be explicitly justified in the feature plan.

## Technical Stack & Deployment Constraints

- **Application & Database:** Next.js (App Router, TypeScript) with PostgreSQL on both the cloud
  host and the local parish office server (deployed via Docker Compose).
- **Synchronization:** Custom append-only/outbox bidirectional sync engine for database records
  paired with asynchronous blob replication between local storage (disk/MinIO) and cloud storage
  (S3/R2).
- **Payments & Currency:** Philippine Peso (`PHP`), supporting cash/walk-in, PayMongo/Xendit
  (GCash, Maya, QR Ph, Cards), and manual bank transfer proof upload.
- **Documents & Notifications:** Server-generated printable PDF Official Receipts and Sacramental
  Certificates with QR verification codes; automated transactional email notifications with an
  extensible notification interface for future SMS integration (e.g., Semaphore/Twilio).
- **Time & Locale:** All timestamps MUST be stored in UTC and displayed/grouped in `Asia/Manila`
  (`UTC+8`) for parish schedules, Mass offertory counts, and financial cutoffs.

## Development Workflow & Quality Gates

- **Spec-Driven Process:** Every feature MUST progress through `/speckit-specify`, `/speckit-plan`,
  `/speckit-tasks`, and `/speckit-implement`, verifying alignment with this constitution at planning
  and review time.
- **Sync-Safe Migrations:** Database schema migrations MUST be backward-compatible during rollout so
  a local parish office node running a prior minor version can complete pending syncs cleanly before
  upgrading.
- **Mandatory Gates:** Changes MUST pass TypeScript type-checking, linting, automated unit and
  integration tests (including idempotent sync-replay tests for any synced entity), and a
  constitution compliance check before merge.

## Governance

This constitution supersedes all ad-hoc development practices for the SPBP Parish Platform. Any
feature plan, pull request, or architectural change MUST verify compliance with all Core Principles
and Technical Constraints; any temporary exception MUST be documented with an explicit rationale
and remediation task.

Amendments follow semantic versioning:
- **MAJOR:** Backward-incompatible removal or redefinition of a core principle or sync/audit guarantee.
- **MINOR:** Addition of a new principle, governance section, or materially expanded requirement.
- **PATCH:** Clarifications, wording refinements, naming updates, or non-semantic edits.

Every amendment MUST update the `Version` and `Last Amended` fields below and document any required
migration steps for both cloud and local parish office nodes.

**Version**: 1.0.0 | **Ratified**: 2026-11-30 | **Last Amended**: 2026-11-30
