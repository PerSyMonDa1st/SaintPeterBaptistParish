# Data Model: SPBP Parish Management Platform

**Feature**: `001-parish-management-platform`  
**Database**: PostgreSQL 16 (identical schema on both `local` parish office node and `cloud` node)  
**Timezone Rule**: All `TIMESTAMPTZ` columns store UTC; business date cutoffs, fiscal years, and calendar displays convert explicitly to `Asia/Manila` (`UTC+8`).

---

## Global Schema Conventions

- **Primary Keys**: `UUID` (UUIDv7, application-generated, time-ordered, globally unique across disconnected nodes).
- **Origin Tracking**: Every synced domain table includes `origin_node` (`ENUM('local', 'cloud')`) and `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`.
- **Monetary Values**: Stored exclusively as `BIGINT` integer Philippine centavos (`amount_centavos`, e.g., `₱250.00` = `25000`, `CHECK (amount_centavos >= 0)` unless explicitly signed in `ledger_entries`). Floating-point types (`REAL`, `DOUBLE PRECISION`) are prohibited.
- **Append-Only Financial & Audit Tables**: `official_receipts` (except status transition `ISSUED -> VOIDED` driven by `receipt_voids`), `receipt_voids`, `ledger_entries`, `mass_offertory_counts`, `audit_logs`, `sync_outbox`, and `payment_webhook_events` forbid `DELETE` at both application and DB policy levels.
- **PostgreSQL Extensions Required**: `btree_gist` (for non-overlapping `TSTZRANGE` booking exclusion constraints).

---

## 1. Synchronization & Node State

### `sync_outbox` (Append-Only per Node)
Stores every local domain mutation atomically alongside the domain write for deterministic peer replication.

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `seq_id` | `BIGSERIAL` | `PRIMARY KEY` | Monotonic cursor on this node only (not synced as PK) |
| `event_id` | `UUID` | `UNIQUE NOT NULL` | UUIDv7 global idempotency key |
| `origin_node` | `node_origin` | `NOT NULL` | `'local'` or `'cloud'` |
| `entity_type` | `VARCHAR(64)` | `NOT NULL` | Table/aggregate name (e.g., `donations`, `sacramental_requests`) |
| `entity_id` | `UUID` | `NOT NULL` | Target record UUIDv7 |
| `operation` | `VARCHAR(32)` | `NOT NULL` | `UPSERT`, `APPEND`, `STATE_TRANSITION` |
| `schema_version` | `INTEGER` | `NOT NULL DEFAULT 1` | Forward/backward-compatible contract version |
| `payload` | `JSONB` | `NOT NULL` | Canonical serialized event payload |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | UTC emission timestamp |

### `sync_inbox_applied` (Idempotency Registry)
Guarantees each remote outbox event is applied at most once.

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `event_id` | `UUID` | `PRIMARY KEY` | Matches remote `sync_outbox.event_id` |
| `origin_node` | `node_origin` | `NOT NULL` | Remote node that emitted the event |
| `applied_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | When applied locally |

### `sync_checkpoints`
Tracks last successfully pushed and pulled cursor per peer node.

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `peer_id` | `VARCHAR(64)` | `PRIMARY KEY` | e.g., `'cloud-primary'` |
| `last_pushed_seq_id` | `BIGINT` | `NOT NULL DEFAULT 0` | Local `sync_outbox.seq_id` confirmed by peer |
| `last_pulled_seq_id` | `BIGINT` | `NOT NULL DEFAULT 0` | Remote `sync_outbox.seq_id` applied locally |
| `last_synced_at` | `TIMESTAMPTZ` | `NULL` | Last successful heartbeat/sync completion |
| `last_error` | `TEXT` | `NULL` | Most recent transient sync error for admin visibility |

### `sync_conflicts`
Captures rare concurrent admin edits on mutable records (never silent overwrites).

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `entity_type` | `VARCHAR(64)` | `NOT NULL` | Affected entity |
| `entity_id` | `UUID` | `NOT NULL` | Affected record ID |
| `local_snapshot` | `JSONB` | `NOT NULL` | Local version prior to resolution |
| `remote_snapshot` | `JSONB` | `NOT NULL` | Incoming remote version |
| `resolution_rule` | `VARCHAR(64)` | `NOT NULL` | e.g., `LOCAL_SLOT_LOCK_WINS`, `STATUS_PRECEDENCE` |
| `resolved_by` | `UUID` | `NULL REFERENCES staff_users(id)` | Staff who acknowledged/reviewed |
| `resolved_at` | `TIMESTAMPTZ` | `NULL` | When reviewed |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

---

## 2. Staff Authentication, RBAC & Audit Logs

### `staff_users`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `email` | `VARCHAR(255)` | `UNIQUE NOT NULL` | Lowercased login identifier |
| `full_name` | `VARCHAR(160)` | `NOT NULL` | Display name on receipts, certs, audit logs |
| `password_hash` | `TEXT` | `NOT NULL` | Argon2id hash (synced so local offline login works) |
| `role` | `staff_role` | `NOT NULL` | `SUPER_ADMIN`, `PARISH_PRIEST`, `SECRETARY_STAFF`, `TREASURER_FINANCE`, `MINISTRY_LEAD` |
| `ministry_id` | `UUID` | `NULL REFERENCES ministries(id)` | Scopes `MINISTRY_LEAD` access |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT true` | Soft deactivation (never hard-deleted for audit integrity) |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `staff_sessions` (Node-Local Only — Not Synced)
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `VARCHAR(128)` | `PRIMARY KEY` | SHA-256 hash of HTTP-only session cookie token |
| `staff_user_id` | `UUID` | `NOT NULL REFERENCES staff_users(id)` | |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` | Sliding or fixed expiry |
| `ip_address` | `VARCHAR(64)` | `NULL` | |
| `user_agent` | `TEXT` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `audit_logs` (Append-Only, Synced)
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `actor_id` | `UUID` | `NULL REFERENCES staff_users(id)` | `NULL` for system/webhook actions |
| `actor_role` | `VARCHAR(32)` | `NOT NULL` | Captured at event time |
| `origin_node` | `node_origin` | `NOT NULL` | Node where action occurred |
| `action` | `VARCHAR(80)` | `NOT NULL` | e.g., `RECEIPT_VOIDED`, `SACRAMENT_APPROVED`, `CERT_ISSUED` |
| `entity_type` | `VARCHAR(64)` | `NOT NULL` | |
| `entity_id` | `UUID` | `NOT NULL` | |
| `before_state` | `JSONB` | `NULL` | Redacted snapshot before change |
| `after_state` | `JSONB` | `NULL` | Redacted snapshot after change |
| `reason` | `TEXT` | `NULL` | Mandatory for voids, revocations, rejections |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

---

## 3. Giving, Offertory, Receipts & Financial Ledger

### `funds`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `code` | `VARCHAR(32)` | `UNIQUE NOT NULL` | e.g., `GEN`, `BLDG`, `CARITAS`, `STIPEND` |
| `name` | `VARCHAR(120)` | `NOT NULL` | e.g., `General Fund`, `Building Fund` |
| `description` | `TEXT` | `NULL` | |
| `is_public_giving_enabled` | `BOOLEAN` | `NOT NULL DEFAULT true` | Shown on public donate page |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT true` | |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `pledges`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `tracking_code` | `VARCHAR(32)` | `UNIQUE NOT NULL` | Public lookup token |
| `parishioner_id` | `UUID` | `NULL REFERENCES parishioners(id)` | Optional link |
| `donor_name` | `VARCHAR(160)` | `NOT NULL` | |
| `donor_email` | `VARCHAR(255)` | `NULL` | |
| `donor_phone` | `VARCHAR(40)` | `NULL` | |
| `fund_id` | `UUID` | `NOT NULL REFERENCES funds(id)` | |
| `amount_centavos` | `BIGINT` | `NOT NULL CHECK (amount_centavos > 0)` | Commitment per interval |
| `frequency` | `VARCHAR(24)` | `NOT NULL` | `WEEKLY`, `MONTHLY`, `QUARTERLY`, `ANNUAL` |
| `status` | `VARCHAR(24)` | `NOT NULL` | `ACTIVE`, `PAUSED`, `COMPLETED`, `CANCELLED` |
| `start_date` | `DATE` | `NOT NULL` | PHT date |
| `end_date` | `DATE` | `NULL` | |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `donations`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `tracking_code` | `VARCHAR(32)` | `UNIQUE NOT NULL` | Public status lookup code |
| `fund_id` | `UUID` | `NOT NULL REFERENCES funds(id)` | |
| `pledge_id` | `UUID` | `NULL REFERENCES pledges(id)` | If fulfilling a pledge installment |
| `parishioner_id` | `UUID` | `NULL REFERENCES parishioners(id)` | Optional staff-linked directory match |
| `donor_name` | `VARCHAR(160)` | `NOT NULL` | `"Anonymous"` if donor opts out of name display |
| `donor_email` | `VARCHAR(255)` | `NULL` | For receipt email |
| `donor_phone` | `VARCHAR(40)` | `NULL` | |
| `is_anonymous` | `BOOLEAN` | `NOT NULL DEFAULT false` | |
| `amount_centavos` | `BIGINT` | `NOT NULL CHECK (amount_centavos > 0)` | Gross amount in PHP centavos |
| `channel` | `VARCHAR(32)` | `NOT NULL` | `WALK_IN_CASH`, `PAYMONGO_GCASH`, `PAYMONGO_MAYA`, `PAYMONGO_QRPH`, `PAYMONGO_CARD`, `XENDIT`, `MANUAL_BANK_TRANSFER` |
| `status` | `VARCHAR(32)` | `NOT NULL` | `PENDING_PAYMENT`, `PENDING_VERIFICATION`, `CONFIRMED`, `REJECTED`, `FAILED`, `VOIDED` |
| `external_payment_ref` | `VARCHAR(128)` | `NULL` | Gateway session/payment ID or bank reference |
| `proof_attachment_id` | `UUID` | `NULL REFERENCES document_attachments(id)` | For `MANUAL_BANK_TRANSFER` |
| `verified_by` | `UUID` | `NULL REFERENCES staff_users(id)` | Staff who recorded cash or verified bank proof |
| `verified_at` | `TIMESTAMPTZ` | `NULL` | |
| `notes` | `TEXT` | `NULL` | |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `payment_webhook_events` (Idempotency Guard)
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `provider` | `VARCHAR(32)` | `NOT NULL` | `paymongo`, `xendit` |
| `provider_event_id` | `VARCHAR(128)` | `NOT NULL` | Unique per provider |
| `event_type` | `VARCHAR(80)` | `NOT NULL` | e.g., `checkout_session.payment.paid` |
| `payload` | `JSONB` | `NOT NULL` | Raw verified webhook payload |
| `processed_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| *Constraint* | `UNIQUE(provider, provider_event_id)` | | Prevents duplicate OR issuance on webhook retries |

### `mass_offertory_counts` (Append-Only, Synced)
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `mass_schedule_id` | `UUID` | `NULL REFERENCES mass_schedules(id)` | Recurring Mass reference (nullable for special Masses) |
| `mass_date` | `DATE` | `NOT NULL` | `Asia/Manila` date of the Mass |
| `mass_time_label` | `VARCHAR(40)` | `NOT NULL` | e.g., `08:00 AM Sunday Mass` |
| `fund_id` | `UUID` | `NOT NULL REFERENCES funds(id)` | e.g., General Offertory or Second Collection fund |
| `denominations` | `JSONB` | `NOT NULL` | `{ "1000": 5, "500": 12, "200": 4, "100": 30, "50": 40, "20": 60, "10": 15, "5": 20, "1": 50, "0.25": 4 }` |
| `total_centavos` | `BIGINT` | `NOT NULL CHECK (total_centavos >= 0)` | Must equal server-recomputed sum of `denominations` |
| `counted_by` | `UUID` | `NOT NULL REFERENCES staff_users(id)` | Primary counter |
| `witness_name` | `VARCHAR(160)` | `NOT NULL` | Second counter/witness name for dual-custody cash control |
| `deposit_reference` | `VARCHAR(128)` | `NULL` | Bank deposit slip ref once banked |
| `status` | `VARCHAR(24)` | `NOT NULL DEFAULT 'RECORDED'` | `RECORDED`, `DEPOSITED`, `VOIDED` |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `document_sequences` (Node-Local Lock Table — Not Synced)
Guarantees gapless per-origin sequential numbers for Official Receipts (`LOC-`/`WEB-`) and Sacramental Certificates (`CLOC-`/`CWEB-`).

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `sequence_type` | `VARCHAR(16)` | `PRIMARY KEY (sequence_type, origin_node, fiscal_year)` | `'OR'` or `'CERT'` |
| `origin_node` | `node_origin` | `PRIMARY KEY (sequence_type, origin_node, fiscal_year)` | `'local'` (`LOC`/`CLOC`) or `'cloud'` (`WEB`/`CWEB`) |
| `fiscal_year` | `SMALLINT` | `PRIMARY KEY (sequence_type, origin_node, fiscal_year)` | PHT year (e.g., `2026`) |
| `last_number` | `INTEGER` | `NOT NULL DEFAULT 0` | Locked with `SELECT ... FOR UPDATE` inside issuance tx |

### `official_receipts` (Append-Only Core, Synced)
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `or_number` | `VARCHAR(32)` | `UNIQUE NOT NULL` | Format: `LOC-2026-000001` or `WEB-2026-000001` |
| `origin_node` | `node_origin` | `NOT NULL` | Matches prefix |
| `verification_token` | `VARCHAR(96)` | `UNIQUE NOT NULL` | HMAC-signed opaque token embedded in QR code |
| `source_type` | `VARCHAR(32)` | `NOT NULL` | `DONATION`, `MASS_INTENTION`, `SACRAMENT_FEE`, `FACILITY_FEE`, `CERTIFICATE_FEE` |
| `source_id` | `UUID` | `NOT NULL` | ID of the originating transaction |
| `fund_id` | `UUID` | `NOT NULL REFERENCES funds(id)` | |
| `payer_name` | `VARCHAR(160)` | `NOT NULL` | |
| `amount_centavos` | `BIGINT` | `NOT NULL CHECK (amount_centavos > 0)` | |
| `payment_method` | `VARCHAR(32)` | `NOT NULL` | `CASH`, `GCASH`, `MAYA`, `QRPH`, `CARD`, `BANK_TRANSFER` |
| `issued_by` | `UUID` | `NULL REFERENCES staff_users(id)` | `NULL` when auto-issued by online payment gateway |
| `issued_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `status` | `VARCHAR(16)` | `NOT NULL DEFAULT 'ISSUED'` | `ISSUED`, `VOIDED` |

### `receipt_voids` (Append-Only, Synced)
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `official_receipt_id` | `UUID` | `UNIQUE NOT NULL REFERENCES official_receipts(id)` | At most one void per OR |
| `voided_by` | `UUID` | `NOT NULL REFERENCES staff_users(id)` | Requires `TREASURER_FINANCE`, `PARISH_PRIEST`, or `SUPER_ADMIN` |
| `reason` | `TEXT` | `NOT NULL CHECK (length(trim(reason)) >= 5)` | Mandatory audit rationale |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `voided_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `ledger_entries` (Append-Only Financial Journal, Synced)
Unified ledger powering all date/fund/channel financial reports.

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `entry_date` | `DATE` | `NOT NULL` | `Asia/Manila` accounting date |
| `entry_type` | `VARCHAR(24)` | `NOT NULL` | `INCOME`, `EXPENSE`, `VOID_REVERSAL`, `ADJUSTMENT` |
| `category` | `VARCHAR(48)` | `NOT NULL` | e.g., `DONATION`, `OFFERTORY`, `STIPEND`, `SACRAMENT_FEE`, `FACILITY_FEE`, `UTILITIES`, `MAINTENANCE`, `PASTORAL` |
| `fund_id` | `UUID` | `NOT NULL REFERENCES funds(id)` | |
| `payment_channel` | `VARCHAR(32)` | `NOT NULL` | Channel or `CASH_DISBURSEMENT` / `BANK_DISBURSEMENT` |
| `amount_centavos` | `BIGINT` | `NOT NULL` | Positive for inflows, negative for outflows/reversals |
| `reference_type` | `VARCHAR(32)` | `NULL` | `OFFICIAL_RECEIPT`, `MASS_OFFERTORY`, `EXPENSE_VOUCHER`, `RECEIPT_VOID` |
| `reference_id` | `UUID` | `NULL` | Linked record ID |
| `description` | `TEXT` | `NOT NULL` | |
| `recorded_by` | `UUID` | `NULL REFERENCES staff_users(id)` | |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

---

## 4. Sacraments & Certificates

### `sacramental_requests`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `tracking_code` | `VARCHAR(32)` | `UNIQUE NOT NULL` | Unguessable public lookup token |
| `request_kind` | `VARCHAR(24)` | `NOT NULL` | `BOOKING`, `CERTIFICATE_COPY` |
| `sacrament_type` | `VARCHAR(24)` | `NOT NULL` | `BAPTISM`, `MARRIAGE`, `CONFIRMATION`, `FUNERAL`, `ANOINTING` |
| `status` | `VARCHAR(32)` | `NOT NULL` | `PENDING_APPROVAL`, `MISSING_REQUIREMENTS`, `APPROVED`, `COMPLETED`, `DECLINED`, `CANCELLED` |
| `applicant_name` | `VARCHAR(160)` | `NOT NULL` | Requestor / contact person |
| `applicant_email` | `VARCHAR(255)` | `NULL` | |
| `applicant_phone` | `VARCHAR(40)` | `NOT NULL` | |
| `subject_details` | `JSONB` | `NOT NULL` | Structured sacrament-specific fields (candidate name, parents, sponsors, spouse, etc.) |
| `preferred_slot` | `TSTZRANGE` | `NULL` | Requested date/time window |
| `confirmed_slot` | `TSTZRANGE` | `NULL` | Populated ONLY when `status IN ('APPROVED', 'COMPLETED')` |
| `venue_id` | `UUID` | `NULL REFERENCES facilities(id)` | Chapel/church venue for slot lock |
| `celebrant_id` | `UUID` | `NULL REFERENCES staff_users(id)` | Assigned priest |
| `stipend_centavos` | `BIGINT` | `NOT NULL DEFAULT 0` | Optional/customary offering |
| `official_receipt_id` | `UUID` | `NULL REFERENCES official_receipts(id)` | Linked OR when fee/stipend paid |
| `staff_notes` | `TEXT` | `NULL` | Internal notes / missing requirement feedback |
| `public_status_note` | `TEXT` | `NULL` | Safe status message visible on `/track` |
| `reviewed_by` | `UUID` | `NULL REFERENCES staff_users(id)` | |
| `reviewed_at` | `TIMESTAMPTZ` | `NULL` | |
| `version` | `INTEGER` | `NOT NULL DEFAULT 1` | Optimistic concurrency version |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| *Exclusion Constraint* | `EXCLUDE USING gist (venue_id WITH =, confirmed_slot WITH &&) WHERE (status IN ('APPROVED', 'COMPLETED') AND venue_id IS NOT NULL AND confirmed_slot IS NOT NULL)` | | Guarantees 0% double-booked confirmed venue slots |
| *Exclusion Constraint* | `EXCLUDE USING gist (celebrant_id WITH =, confirmed_slot WITH &&) WHERE (status IN ('APPROVED', 'COMPLETED') AND celebrant_id IS NOT NULL AND confirmed_slot IS NOT NULL)` | | Guarantees a celebrant cannot be double-booked |

### `sacramental_registers` (Permanent Canonical Register)
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `sacrament_type` | `VARCHAR(24)` | `NOT NULL` | `BAPTISM`, `MARRIAGE`, `CONFIRMATION`, `FUNERAL`, `ANOINTING` |
| `book_number` | `VARCHAR(32)` | `NOT NULL` | Physical parish register book # |
| `page_number` | `VARCHAR(32)` | `NOT NULL` | Register page # |
| `line_number` | `VARCHAR(32)` | `NOT NULL` | Register line/entry # |
| `sacrament_date` | `DATE` | `NOT NULL` | PHT date administered |
| `subject_full_name` | `VARCHAR(200)` | `NOT NULL` | Indexed for staff certificate lookups |
| `secondary_full_name` | `VARCHAR(200)` | `NULL` | Spouse name for Marriage |
| `celebrant_name` | `VARCHAR(160)` | `NOT NULL` | |
| `canonical_data` | `JSONB` | `NOT NULL` | Parents, birth date/place, sponsors, annotations/marginalia |
| `request_id` | `UUID` | `NULL REFERENCES sacramental_requests(id)` | Originating booking if any |
| `parishioner_id` | `UUID` | `NULL REFERENCES parishioners(id)` | Optional directory link |
| `recorded_by` | `UUID` | `NOT NULL REFERENCES staff_users(id)` | |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| *Constraint* | `UNIQUE(sacrament_type, book_number, page_number, line_number)` | | Matches physical canonical register coordinates |

### `sacramental_certificates` (Append-Only Issuance, Synced)
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `certificate_number` | `VARCHAR(40)` | `UNIQUE NOT NULL` | Origin-prefixed: `CLOC-2026-000001` or `CWEB-2026-000001` |
| `verification_token` | `VARCHAR(96)` | `UNIQUE NOT NULL` | HMAC-signed QR token |
| `register_id` | `UUID` | `NOT NULL REFERENCES sacramental_registers(id)` | |
| `purpose` | `VARCHAR(160)` | `NOT NULL` | e.g., `For Marriage Purposes`, `For School Enrollment` |
| `issued_by` | `UUID` | `NOT NULL REFERENCES staff_users(id)` | |
| `issued_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `status` | `VARCHAR(16)` | `NOT NULL DEFAULT 'VALID'` | `VALID`, `REVOKED` |
| `revoked_by` | `UUID` | `NULL REFERENCES staff_users(id)` | |
| `revoked_reason` | `TEXT` | `NULL` | |
| `revoked_at` | `TIMESTAMPTZ` | `NULL` | |
| `origin_node` | `node_origin` | `NOT NULL` | |

---

## 5. Mass Schedules, Intentions & Live Streaming

### `mass_schedules`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `title` | `VARCHAR(120)` | `NOT NULL` | e.g., `Sunday Morning Mass`, `Anticipated Mass` |
| `day_of_week` | `SMALLINT` | `NULL CHECK (day_of_week BETWEEN 0 AND 6)` | `0=Sun..6=Sat` for recurring; `NULL` for special dated Mass |
| `special_date` | `DATE` | `NULL` | For feast days / Simbang Gabi / Holy Week |
| `start_time_pht` | `TIME` | `NOT NULL` | Local `Asia/Manila` start time |
| `language` | `VARCHAR(40)` | `NOT NULL DEFAULT 'Tagalog'` | e.g., `Tagalog`, `English`, `Bilingual` |
| `is_livestreamed` | `BOOLEAN` | `NOT NULL DEFAULT false` | Indicates scheduled stream |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT true` | |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `mass_intentions`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `tracking_code` | `VARCHAR(32)` | `UNIQUE NOT NULL` | Public lookup code |
| `mass_schedule_id` | `UUID` | `NULL REFERENCES mass_schedules(id)` | |
| `target_mass_date` | `DATE` | `NOT NULL` | PHT date |
| `target_mass_time` | `TIME` | `NOT NULL` | PHT time |
| `intention_type` | `VARCHAR(24)` | `NOT NULL` | `THANKSGIVING`, `SOUL`, `PETITION`, `HEALING`, `BIRTHDAY`, `ANNIVERSARY` |
| `offered_for` | `TEXT` | `NOT NULL` | Names printed on celebrant intention sheet |
| `requested_by_name` | `VARCHAR(160)` | `NOT NULL` | |
| `requested_by_email` | `VARCHAR(255)` | `NULL` | |
| `stipend_centavos` | `BIGINT` | `NOT NULL DEFAULT 0 CHECK (stipend_centavos >= 0)` | Optional stipend |
| `donation_id` | `UUID` | `NULL REFERENCES donations(id)` | Linked payment/cash record if stipend > 0 |
| `status` | `VARCHAR(24)` | `NOT NULL` | `PENDING_APPROVAL`, `CONFIRMED`, `OFFERED`, `CANCELLED` |
| `approved_by` | `UUID` | `NULL REFERENCES staff_users(id)` | |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `livestream_sessions`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `title` | `VARCHAR(160)` | `NOT NULL` | e.g., `1st Sunday of Advent - 9:00 AM Mass` |
| `platform` | `VARCHAR(16)` | `NOT NULL` | `YOUTUBE`, `FACEBOOK` |
| `source_url` | `TEXT` | `NOT NULL` | Admin-entered URL |
| `embed_url` | `TEXT` | `NOT NULL` | Server-sanitized allowlisted embed URL |
| `mass_schedule_id` | `UUID` | `NULL REFERENCES mass_schedules(id)` | |
| `scheduled_start_at` | `TIMESTAMPTZ` | `NOT NULL` | |
| `status` | `VARCHAR(16)` | `NOT NULL` | `SCHEDULED`, `LIVE`, `ARCHIVED` |
| `celebrant_name` | `VARCHAR(160)` | `NULL` | |
| `published_by` | `UUID` | `NOT NULL REFERENCES staff_users(id)` | |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

---

## 6. Facilities, Events & Parishioner/Ministry Registry

### `facilities`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `name` | `VARCHAR(120)` | `UNIQUE NOT NULL` | e.g., `Main Church`, `Parish Hall`, `Adoration Chapel` |
| `capacity` | `INTEGER` | `NULL` | |
| `suggested_fee_centavos` | `BIGINT` | `NOT NULL DEFAULT 0` | |
| `is_public_bookable` | `BOOLEAN` | `NOT NULL DEFAULT true` | |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT true` | |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `facility_reservations`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `tracking_code` | `VARCHAR(32)` | `UNIQUE NOT NULL` | |
| `facility_id` | `UUID` | `NOT NULL REFERENCES facilities(id)` | |
| `ministry_id` | `UUID` | `NULL REFERENCES ministries(id)` | If requested by a ministry |
| `requester_name` | `VARCHAR(160)` | `NOT NULL` | |
| `requester_email` | `VARCHAR(255)` | `NULL` | |
| `requester_phone` | `VARCHAR(40)` | `NOT NULL` | |
| `purpose` | `TEXT` | `NOT NULL` | |
| `requested_slot` | `TSTZRANGE` | `NOT NULL` | |
| `confirmed_slot` | `TSTZRANGE` | `NULL` | Populated ONLY on `APPROVED` / `COMPLETED` |
| `status` | `VARCHAR(24)` | `NOT NULL` | `PENDING_APPROVAL`, `APPROVED`, `COMPLETED`, `DECLINED`, `CANCELLED` |
| `official_receipt_id` | `UUID` | `NULL REFERENCES official_receipts(id)` | Optional facility fee OR |
| `reviewed_by` | `UUID` | `NULL REFERENCES staff_users(id)` | |
| `version` | `INTEGER` | `NOT NULL DEFAULT 1` | |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| *Exclusion Constraint* | `EXCLUDE USING gist (facility_id WITH =, confirmed_slot WITH &&) WHERE (status IN ('APPROVED', 'COMPLETED') AND confirmed_slot IS NOT NULL)` | | Guarantees zero overlapping approved hall reservations |

### `parish_events`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `title` | `VARCHAR(160)` | `NOT NULL` | |
| `description` | `TEXT` | `NOT NULL` | |
| `starts_at` | `TIMESTAMPTZ` | `NOT NULL` | |
| `ends_at` | `TIMESTAMPTZ` | `NOT NULL` | |
| `facility_id` | `UUID` | `NULL REFERENCES facilities(id)` | |
| `ministry_id` | `UUID` | `NULL REFERENCES ministries(id)` | |
| `is_public` | `BOOLEAN` | `NOT NULL DEFAULT true` | Displayed on public events calendar |
| `published_by` | `UUID` | `NOT NULL REFERENCES staff_users(id)` | |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `families`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `family_name` | `VARCHAR(160)` | `NOT NULL` | Household surname / label |
| `address` | `TEXT` | `NULL` | |
| `barangay_zone` | `VARCHAR(80)` | `NULL` | Parish chapel/zone grouping |
| `primary_phone` | `VARCHAR(40)` | `NULL` | |
| `primary_email` | `VARCHAR(255)` | `NULL` | |
| `notes` | `TEXT` | `NULL` | |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `parishioners`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `family_id` | `UUID` | `NULL REFERENCES families(id)` | Optional household link |
| `first_name` | `VARCHAR(80)` | `NOT NULL` | |
| `middle_name` | `VARCHAR(80)` | `NULL` | |
| `last_name` | `VARCHAR(80)` | `NOT NULL` | |
| `birth_date` | `DATE` | `NULL` | |
| `email` | `VARCHAR(255)` | `NULL` | |
| `phone` | `VARCHAR(40)` | `NULL` | |
| `household_role` | `VARCHAR(40)` | `NULL` | e.g., `HEAD`, `SPOUSE`, `CHILD`, `MEMBER` |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT true` | |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `ministries`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `name` | `VARCHAR(120)` | `UNIQUE NOT NULL` | |
| `category` | `VARCHAR(32)` | `NOT NULL` | `LITURGICAL`, `SOCIAL_ACTION`, `YOUTH`, `FORMATION`, `FINANCE_ADMIN` |
| `description` | `TEXT` | `NULL` | |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT true` | |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `ministry_memberships`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `ministry_id` | `UUID` | `NOT NULL REFERENCES ministries(id)` | |
| `parishioner_id` | `UUID` | `NOT NULL REFERENCES parishioners(id)` | |
| `role_title` | `VARCHAR(80)` | `NULL` | e.g., `Coordinator`, `Lector`, `Choir Member` |
| `joined_date` | `DATE` | `NULL` | |
| `status` | `VARCHAR(16)` | `NOT NULL DEFAULT 'ACTIVE'` | `ACTIVE`, `INACTIVE` |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| *Constraint* | `UNIQUE(ministry_id, parishioner_id)` | | Prevents duplicate membership rows |

> **Phased Migration FK Note**: Nullable cross-story foreign keys (`pledges.parishioner_id`, `donations.parishioner_id`, `mass_offertory_counts.mass_schedule_id`, `sacramental_registers.parishioner_id`) are created as nullable `UUID` columns in earlier migrations and linked via `ALTER TABLE ... ADD CONSTRAINT` when `mass_schedules` and `parishioners` are created so earlier MVP migrations execute cleanly standalone.

---

## 7. Encrypted Documents & Notification Outbox

### `document_attachments` (Synced Metadata + Async Blob Replication)
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `owner_entity_type` | `VARCHAR(64)` | `NOT NULL` | `SACRAMENTAL_REQUEST`, `DONATION_PROOF`, `EXPENSE_VOUCHER` |
| `owner_entity_id` | `UUID` | `NOT NULL` | |
| `document_label` | `VARCHAR(80)` | `NOT NULL` | e.g., `PSA_BIRTH_CERT`, `BANK_TRANSFER_SLIP`, `VALID_ID` |
| `sensitivity` | `VARCHAR(16)` | `NOT NULL` | `CONFIDENTIAL` (AES-256-GCM encrypted) or `STANDARD` |
| `storage_key` | `TEXT` | `UNIQUE NOT NULL` | Canonical S3/MinIO object key (`{entity}/{id}/{uuid}.enc`) |
| `original_filename` | `VARCHAR(255)` | `NOT NULL` | Sanitized display name |
| `mime_type` | `VARCHAR(80)` | `NOT NULL` | Magic-byte verified |
| `size_bytes` | `INTEGER` | `NOT NULL CHECK (size_bytes <= 10485760)` | Max 10 MB |
| `sha256_hex` | `CHAR(64)` | `NOT NULL` | Integrity checksum verified on blob sync |
| `wrapped_dek` | `TEXT` | `NULL` | Base64 encrypted per-file DEK (non-null when `CONFIDENTIAL`) |
| `encryption_iv` | `TEXT` | `NULL` | Base64 96-bit GCM IV |
| `encryption_tag` | `TEXT` | `NULL` | Base64 128-bit GCM auth tag |
| `local_synced_at` | `TIMESTAMPTZ` | `NULL` | Timestamp when blob verified in local MinIO |
| `cloud_synced_at` | `TIMESTAMPTZ` | `NULL` | Timestamp when blob verified in cloud S3/R2 |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `notification_outbox` (Synced Email / Future SMS Queue)
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY` | UUIDv7 |
| `dedupe_key` | `VARCHAR(160)` | `UNIQUE NOT NULL` | `{channel}:{template}:{entity_id}:{event_version}` |
| `channel` | `VARCHAR(16)` | `NOT NULL DEFAULT 'EMAIL'` | `EMAIL` (v1), `SMS` (reserved future adapter) |
| `recipient` | `VARCHAR(255)` | `NOT NULL` | Email address (or E.164 phone later) |
| `template_name` | `VARCHAR(64)` | `NOT NULL` | e.g., `DONATION_RECEIPT`, `BOOKING_APPROVED`, `CERT_READY` |
| `template_vars` | `JSONB` | `NOT NULL` | Safe non-sensitive render payload |
| `status` | `VARCHAR(24)` | `NOT NULL DEFAULT 'PENDING'` | `PENDING`, `SENDING`, `SENT`, `FAILED_PERMANENT` |
| `attempt_count` | `SMALLINT` | `NOT NULL DEFAULT 0` | Exponential backoff retries |
| `provider_message_id` | `VARCHAR(160)` | `NULL` | Delivery receipt from Resend/SMTP |
| `last_error` | `TEXT` | `NULL` | |
| `sent_at` | `TIMESTAMPTZ` | `NULL` | |
| `origin_node` | `node_origin` | `NOT NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

---

## 8. Key State Transitions

- **Donation**: `PENDING_PAYMENT` → `CONFIRMED` (gateway webhook) | `FAILED`; `PENDING_VERIFICATION` (manual bank proof) → `CONFIRMED` | `REJECTED`; `WALK_IN_CASH` enters directly as `CONFIRMED`; `CONFIRMED` → `VOIDED` (only via `receipt_voids`).
- **Official Receipt**: `ISSUED` → `VOIDED` (one-way, immutable, requires `receipt_voids` + reversing `ledger_entries`).
- **Sacramental Request & Facility Reservation**:
  - Created on `cloud`: MUST start as `PENDING_APPROVAL` (`confirmed_slot = NULL`).
  - Created on `local` walk-in by staff: may enter as `PENDING_APPROVAL` or directly `APPROVED` (if venue & celebrant GiST exclusion check succeeds).
  - Transitions: `PENDING_APPROVAL` → `MISSING_REQUIREMENTS` ↔ `PENDING_APPROVAL` → `APPROVED` (acquires `confirmed_slot`) → `COMPLETED`; or `PENDING_APPROVAL` / `APPROVED` → `DECLINED` / `CANCELLED` (clears `confirmed_slot` lock).
- **Sacramental Certificate**: `VALID` → `REVOKED` (one-way with mandatory reason and audit log).
