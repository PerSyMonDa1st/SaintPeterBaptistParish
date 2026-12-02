# Feature Specification: SPBP Parish Management Platform

**Feature Branch**: `001-parish-management-platform`

**Created**: 2026-11-30

**Status**: Draft

**Input**: User description: "A parish website that handles every transaction that a parish has, with an admin portal, cloud and local database synchronization so transactions can happen online and offline, live streaming, and cash giving and donations."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Online & Walk-In Cash Giving, Donations, and Offertory Counts (Priority: P1)

Parishioners can give donations, tithes, love offerings, and recurring pledges either online (via GCash, Maya, QR Ph, payment cards, or bank transfer with proof upload) or in person at the parish office using cash. Parish office staff and finance officers can also record anonymous Sunday and weekday Mass offertory basket collections with cash denomination breakdowns, assign every contribution to a designated parish fund (such as General Fund, Building Fund, or Caritas), and issue printable Official Receipts with scannable QR verification codes.

**Why this priority**: Giving and donations are the financial lifeblood of the parish and must work reliably both online and at the walk-in counter from day one, with complete auditability.

**Independent Test**: Can be fully tested by submitting an online donation, recording a walk-in cash donation, logging a Mass offertory denomination count, and verifying that each produces an accurate Official Receipt (for named giving) and reconciles in the parish financial ledger.

**Acceptance Scenarios**:

1. **Given** a parishioner visits the public giving page without logging in, **When** they choose a fund, enter an amount in PHP, select an instant online payment channel, and complete payment, **Then** the system records the donation, generates an Official Receipt with a `WEB-` series number and QR verification code, displays a unique tracking code, and sends a confirmation email with the printable receipt.
2. **Given** a parishioner submits an online bank transfer donation with a payment proof image, **When** a Finance or Secretary staff member reviews and verifies the proof in the admin portal, **Then** the donation status updates to confirmed, an Official Receipt is issued, and the parishioner receives an email confirmation.
3. **Given** a parishioner gives cash in person at the parish office (even while the office has no internet connection), **When** staff records the donor details, fund, and amount, **Then** the system immediately issues a printable PDF Official Receipt with a `LOC-` series number and QR verification code.
4. **Given** a Sunday Mass concludes, **When** authorized finance staff records the anonymous offertory collection with denomination counts (bills and coins) linked to that Mass schedule, **Then** the system validates the denomination total and posts the collection to the parish financial ledger.

---

### User Story 2 - Offline-Capable Parish Office Operations & Bidirectional Sync (Priority: P1)

Parish office staff can continue processing every walk-in transaction—cash giving, Mass intentions, sacramental bookings, facility reservations, certificate issuance, and document uploads—during internet outages using the parish office's local system. When internet connectivity is restored, all local transactions, receipts, and attached documents automatically synchronize with the cloud website, and all new online requests, donations, and uploaded files flow down to the parish office without data loss or duplicate conflicts.

**Why this priority**: Reliable parish office operations during frequent internet interruptions are a core requirement; without deterministic offline-to-online sync, walk-in services would stall whenever connectivity drops.

**Independent Test**: Can be fully tested by disconnecting the parish office node from the internet, recording walk-in donations, bookings, and document uploads locally while simultaneously submitting online requests and donations on the cloud website, reconnecting, and verifying both sides converge to the exact same state with zero lost records or colliding receipt numbers.

**Acceptance Scenarios**:

1. **Given** the parish office has lost internet connectivity, **When** staff records walk-in cash donations, confirms a local sacramental slot, and attaches scanned requirement documents, **Then** all transactions complete normally with `LOC-` receipts and queue automatically for synchronization.
2. **Given** both the offline parish office and the online cloud website recorded new transactions during an outage, **When** connectivity returns, **Then** all transaction records and attached files synchronize bidirectionally without duplicating records or overwriting either side's entries.
3. **Given** an online parishioner submitted a booking request for a date and time that parish staff already booked for a walk-in while offline, **When** synchronization completes, **Then** the walk-in confirmation remains intact while the online request remains in `Pending Approval` status for staff to reschedule or decline with a reason.

---

### User Story 3 - Sacramental Bookings, Requirement Uploads & Certificates (Priority: P2)

Parishioners can submit requests for sacraments (Baptism, Marriage, Confirmation, Funeral, Anointing of the Sick) and request official sacramental certificates online without creating an account, uploading required documents (such as PSA birth certificates or IDs) and tracking their request status with a reference code. Parish staff can review uploaded requirements, approve and lock calendar slots, record sacramental register details, and generate printable PDF sacramental certificates with QR verification codes.

**Why this priority**: Sacramental administration and certificate issuance are the highest-volume pastoral services handled by a parish office.

**Independent Test**: Can be fully tested by submitting an online Baptism request with attached documents, tracking its status via reference code, approving and scheduling it in the admin portal, and issuing and verifying a QR-coded Baptismal Certificate PDF.

**Acceptance Scenarios**:

1. **Given** a parishioner completes a sacramental booking form online and uploads required documents, **When** they submit the form, **Then** the request enters `Pending Approval` status, does not lock the calendar slot yet, generates an unguessable tracking code, and sends an acknowledgment email.
2. **Given** a parishioner enters their tracking code on the public status lookup page, **When** they submit the code, **Then** they see the current workflow stage (e.g., Pending Review, Missing Requirements, Approved, Completed) without exposing sensitive attached documents publicly.
3. **Given** a Secretary or Parish Priest reviews a complete sacramental request in the admin portal, **When** they approve and assign a date, time, and celebrant, **Then** the calendar slot is locked against double-booking and the parishioner is notified by email.
4. **Given** a sacrament has been recorded in the parish sacramental register, **When** authorized staff generates a sacramental certificate, **Then** the system produces a printable PDF with a unique QR verification code that anyone can scan to verify authenticity.

---

### User Story 4 - Mass Intentions, Schedules & Live Streaming Hub (Priority: P2)

Parishioners can view the weekly and special Mass schedule, watch live-streamed Masses embedded from YouTube Live or Facebook Live directly on the parish website, browse an archive of past Mass recordings, submit Mass intentions (Thanksgiving, Soul, Petition, Healing) with optional stipends, and click a quick-donate button while watching Mass. Parish staff can manage Mass schedules, toggle live-stream embeds, and print consolidated Mass intention lists per Mass for the celebrant.

**Why this priority**: Mass schedules, intentions, and live streaming drive daily engagement for both in-person and homebound parishioners.

**Independent Test**: Can be fully tested by publishing a live Mass embed, submitting a Mass intention with a stipend from the live page, printing the celebrant's intention list for that Mass from the admin portal, and archiving the past Mass link.

**Acceptance Scenarios**:

1. **Given** parish media staff activates a YouTube Live or Facebook Live Mass broadcast in the admin portal, **When** a parishioner visits the website, **Then** a prominent "Live Now" indicator appears and opens the embedded stream alongside quick-donate and live prayer/intention submission actions.
2. **Given** a parishioner submits a Mass intention for an upcoming Mass schedule (online or walk-in), **When** staff confirms the intention (and any accompanying stipend), **Then** the intention appears on the printable celebrant intention sheet for that specific Mass date and time.
3. **Given** a live Mass ends, **When** staff marks the broadcast ended and saves the recording link, **Then** the "Live Now" banner clears automatically and the recording becomes available in the Mass video archive.

---

### User Story 5 - Facility Reservations, Parish Events & Parishioner/Ministry Registry (Priority: P3)

Parishioners and ministry leads can view the parish events calendar and request reservations for parish halls, chapels, or meeting rooms. Parish staff can manage the parishioner and family directory, track ministry and organization memberships, approve facility bookings without scheduling overlaps, and publish parish announcements and events.

**Why this priority**: Centralizing facility scheduling, events, and ministry directories completes the "every parish transaction" scope while remaining cleanly separable from core giving and sacraments.

**Independent Test**: Can be fully tested by creating a family record and ministry assignment in the registry, submitting a public hall reservation request, approving it in the admin portal while blocking conflicting slots, and displaying the approved event on the public calendar.

**Acceptance Scenarios**:

1. **Given** a parishioner or ministry lead requests a parish hall reservation online, **When** they submit the date, time range, purpose, and contact details, **Then** the request enters `Pending Approval` with a tracking code and does not block the hall until approved.
2. **Given** staff approves a facility reservation for a specific hall and time range, **When** another request overlaps the same hall and time, **Then** the admin portal flags the conflict and prevents double-booking.
3. **Given** authorized staff opens the Parishioner & Ministry Registry, **When** they add or update a family household, link individual members, and assign ministry roles, **Then** the updated directory is searchable by staff and Ministry Leads within their permitted scope.

---

### User Story 6 - Admin Portal, Role-Based Access, Financial Reporting & Audit Trail (Priority: P2)

Authorized parish personnel (Super Admin, Parish Priest, Secretary/Staff, Treasurer/Finance, and Ministry Lead) log into the Admin Portal to manage daily operations according to their role permissions. Finance staff can record parish expenses, void erroneous receipts with documented reasons, and generate printable financial summary reports by date range and fund. Leadership can review immutable audit logs of all approvals, financial entries, voids, and certificate issuances.

**Why this priority**: Strict role separation, financial reporting, and audit trails are essential for parish accountability and data privacy compliance.

**Independent Test**: Can be fully tested by logging in with each of the five staff roles, verifying role-restricted actions are enforced, voiding an Official Receipt with a reason, generating a fund-based financial report, and inspecting the resulting audit log entries.

**Acceptance Scenarios**:

1. **Given** a staff user logs in with the `Ministry Lead` role, **When** they attempt to access financial ledger totals, void receipts, or view confidential sacramental documents outside their scope, **Then** access is denied.
2. **Given** a `Treasurer/Finance` user needs to correct a mistaken Official Receipt, **When** they void the receipt and provide a mandatory reason, **Then** the original receipt remains preserved as `Voided` (never deleted), a compensating ledger entry is recorded, and an immutable audit log entry captures the actor, timestamp, and reason.
3. **Given** the `Parish Priest` or `Treasurer/Finance` requests a monthly financial report, **When** they select a date range (in Philippine time) and optional fund filter, **Then** the system produces a reconciled summary of online giving, walk-in cash, Mass offertory counts, stipends, and parish expenses.

---

### Edge Cases

- **Duplicate Online Payment Confirmations or Retries**: What happens when an online payment provider sends the same payment confirmation multiple times? The system must process each payment once, never issuing duplicate Official Receipts or double-counting ledger totals.
- **Extended Offline Outage (Days/Weeks)**: What happens when the local parish office operates offline for several days with hundreds of walk-in receipts and scanned files? All transactions must queue safely without performance degradation, sync in chronological order upon reconnection, and resume cleanly if the connection drops mid-sync.
- **Conflicting Offline Walk-In vs. Online Request**: Because online bookings enter as `Pending Approval` and never lock slots automatically, offline walk-in confirmations always take precedence; staff sees the conflict warning upon sync and contacts the online requester to reschedule.
- **Voiding a Receipt Already Synced**: Voiding a receipt on either node creates a new append-only void/adjustment event referencing the original receipt ID so both nodes reflect the voided status and updated ledger balance after sync.
- **QR Code Verification of a Voided Receipt or Revoked Certificate**: Scanning the QR code of a voided Official Receipt or revoked certificate must clearly display its `Voided`/`Revoked` status rather than appearing valid.
- **Invalid or Oversized File Uploads**: Uploading unsupported file formats or oversized attachments for sacramental requirements or bank transfer proofs must be rejected with clear, user-friendly guidance before submission.
- **Missing Email Delivery During Outage**: When notifications are triggered while the local node is offline, outgoing emails must queue and send automatically once connectivity is restored, without duplicating emails.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST allow public visitors to submit donations, Mass intentions, sacramental booking requests, certificate requests, and facility reservation requests without creating or logging into a user account.
- **FR-002**: System MUST generate an unguessable reference/tracking code for every public submission and provide a public status lookup page that shows current workflow status without exposing private personal documents.
- **FR-003**: System MUST support Philippine Peso (`PHP`) monetary transactions across all giving channels: named walk-in cash, anonymous Mass offertory counts with denomination breakdowns, fund designations, recurring pledges, automated online payments (GCash, Maya, QR Ph, and payment cards), and manual bank transfers with proof-of-payment image upload.
- **FR-004**: System MUST store and compute all monetary values with exact centavo precision (zero rounding drift).
- **FR-005**: System MUST generate printable PDF Official Receipts with unique origin-prefixed sequential numbers (`LOC-` for parish office walk-ins, `WEB-` for online transactions) and an embedded scannable QR verification code.
- **FR-006**: System MUST preserve all financial records, donations, offertory counts, ledger entries, and Official Receipts as append-only records; corrections MUST only occur via explicit void or adjustment entries capturing actor, timestamp, and reason.
- **FR-007**: System MUST operate fully offline at the parish office for all walk-in transactions, document uploads, receipt printing, and certificate generation, and synchronize all transaction records and attached files bidirectionally with the cloud website once internet connectivity is available.
- **FR-008**: System MUST ensure bidirectional synchronization is idempotent, resumable after mid-sync interruptions, and conflict-safe across arbitrary offline durations.
- **FR-009**: System MUST place all online sacramental bookings, Mass intention requests, and facility reservations into `Pending Approval` status so they never lock parish calendar slots until explicitly approved by authorized parish staff.
- **FR-010**: System MUST prevent overlapping confirmed bookings for the same facility or conflicting celebrant/venue sacramental slots.
- **FR-011**: System MUST support sacramental workflow management (Baptism, Marriage, Confirmation, Funeral, Anointing of the Sick), including requirement checklists, confidential document uploads, sacramental register entries, and printable PDF sacramental certificates with QR verification codes.
- **FR-012**: System MUST provide a public QR verification page that confirms whether a scanned Official Receipt or Sacramental Certificate is authentic, valid, or voided/revoked, displaying only minimal non-sensitive verification details.
- **FR-013**: System MUST support Mass schedule management, Mass intention intake (online and walk-in), and printable per-Mass intention lists for celebrants.
- **FR-014**: System MUST support live streaming via embedded YouTube Live and Facebook Live streams with a configurable "Live Now" indicator, an archive of past Mass recordings, live prayer/intention intake, and a quick-donate action on the stream page.
- **FR-015**: System MUST maintain a Parishioner and Family Registry linked to parish ministries and organizations, searchable by authorized staff.
- **FR-016**: System MUST support parish expense recording and produce reconciled financial reports filtered by date range (in `Asia/Manila` `UTC+8` time), payment channel, and fund designation.
- **FR-017**: System MUST enforce Role-Based Access Control (RBAC) in the Admin Portal across five distinct roles: `Super Admin`, `Parish Priest`, `Secretary/Staff`, `Treasurer/Finance`, and `Ministry Lead`.
- **FR-018**: System MUST encrypt sensitive personal and sacramental documents (such as PSA certificates and government IDs) at rest on both local and cloud storage and restrict access strictly to authorized staff roles, aligning with the Philippine Data Privacy Act (RA 10173).
- **FR-019**: System MUST record immutable audit logs for all administrative approvals, rejections, receipt voids, financial adjustments, certificate issuances, role changes, and manual sync actions.
- **FR-020**: System MUST send automated email notifications for submission acknowledgments, payment confirmations, booking approvals/reschedules, and certificate readiness, queuing emails when offline for delivery upon reconnection, and providing an extensible notification pathway for future SMS support.

### Key Entities *(include if feature involves data)*

- **Transaction Origin & Sync Event**: Represents an auditable change record produced by either the `local` parish office node or the `cloud` website, carrying a unique identifier, timestamp, entity reference, and sync status.
- **Donation & Pledge**: Represents a monetary contribution (named cash, online gateway payment, manual bank transfer, or recurring pledge commitment), linked to a Fund, optional Parishioner, payment channel, verification status, and Official Receipt.
- **Mass Offertory Count**: Represents an anonymous bulk cash collection from a specific Mass schedule, capturing denomination breakdowns, total amount, counting staff, and deposit/reconciliation status.
- **Official Receipt**: Represents a sequential, immutable financial receipt (`LOC-` or `WEB-` series) with payer name, fund allocation, amount, void status, void reason (if voided), and QR verification token.
- **Financial Ledger Entry**: Represents an append-only income, expense, or adjustment entry categorized by fund and date for parish financial reporting.
- **Sacramental Request & Register Record**: Represents a booking or certificate request for Baptism, Marriage, Confirmation, Funeral, or Anointing, including status, tracking code, required document attachments, scheduled slot, celebrant, and permanent register metadata.
- **Sacramental Certificate**: Represents an issued official certificate linked to a Sacramental Register Record, carrying an issuance number, issuing staff, status (valid/revoked), and QR verification token.
- **Mass Schedule & Mass Intention**: Represents recurring or special Mass times, associated live-stream/archive links, and individual intentions (type, offered-for names, requestor, optional stipend, approval status).
- **Facility & Facility Reservation**: Represents bookable parish spaces (halls, chapels, rooms) and reservation requests with time slots, approval status, and conflict checks.
- **Parishioner, Family & Ministry**: Represents household records, individual parishioners, and their memberships/roles in parish ministries and organizations.
- **Staff User & Audit Log**: Represents authenticated admin portal users assigned one of the five RBAC roles and the immutable log of every privileged action they perform.
- **Document Attachment**: Represents an uploaded file (sacramental requirement or payment proof) with encryption metadata, access policy, and local/cloud replication status.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Parishioners can complete an online donation or Mass intention submission without creating an account in under 2 minutes on a mobile device.
- **SC-002**: Parish office staff can record a walk-in cash donation and print a QR-coded Official Receipt in under 45 seconds, both online and during a complete internet outage.
- **SC-003**: 100% of offline walk-in transactions, receipts, and attached documents synchronize bidirectionally with the cloud within 2 minutes of internet restoration (for typical daily volumes up to 500 records), with zero lost records and zero Official Receipt number collisions.
- **SC-004**: 0% double-booked confirmed calendar slots occur across concurrent online and offline booking activity.
- **SC-005**: 100% of financial reports reconcile to the exact centavo across walk-in cash, Mass offertory counts, online gateway payments, verified bank transfers, and voided adjustments.
- **SC-006**: Anyone scanning a QR code on a printed Official Receipt or Sacramental Certificate receives an authenticity verdict in under 3 seconds.
- **SC-007**: Unauthorized staff roles are blocked from restricted actions and sensitive sacramental files 100% of the time, with every privileged action recorded in the audit log.
- **SC-008**: During a live-streamed Mass, parishioners can view the live broadcast, submit an intention, and open the quick-donate flow from the same page with zero self-hosted video bandwidth cost to the parish.

## Assumptions

- The parish operates in the Philippines using Philippine Pesos (`PHP`) and `Asia/Manila` (`UTC+8`) as the canonical business timezone for Mass schedules, booking slots, and financial cutoffs.
- The parish office has a dedicated local computer or mini-server capable of running the local node during office hours, with a standard receipt/document printer attached.
- Parish media volunteers already broadcast (or will broadcast) Masses to YouTube Live and/or Facebook Live using standard tools (such as OBS or a smartphone) and only need to paste/manage stream links in the Admin Portal.
- Parishioners have access to a web browser and email address for online submissions and notifications; walk-in parishioners without email can still transact fully in person with printed receipts and reference slips.
- Initial release uses automated email notifications; SMS notifications are deferred to a future phase while keeping notification triggers cleanly extensible.
- Data retention for financial and sacramental records follows standard Philippine parish and diocesan archival practices (sacramental registers and financial ledgers are retained permanently; temporary requirement uploads may be purged per parish privacy policy after completion).
