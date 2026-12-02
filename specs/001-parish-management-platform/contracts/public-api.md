# Public API & Webhook Contracts

**Feature**: `001-parish-management-platform`  
**Base Path**: `/api/public/*` and `/api/webhooks/*`  
**Authentication**: None required (public accountless UX). Write endpoints enforce strict schema validation (Zod), IP rate limiting, and anti-abuse throttling.

---

## 1. Giving, Donations & Pledges

### `GET /api/public/funds`
Returns active public funds (`id`, `code`, `name`, `description`) for donation and pledge forms.

### `POST /api/public/donations/checkout`
Creates an automated online donation (`PENDING_PAYMENT`) via PayMongo/Xendit and returns a hosted checkout URL.

- **Request**:
  ```json
  {
    "fundId": "019...",
    "pledgeId": null,
    "donorName": "Juan Dela Cruz",
    "donorEmail": "juan@example.com",
    "donorPhone": "+639171234567",
    "isAnonymous": false,
    "amountCentavos": 50000,
    "paymentMethod": "GCASH",
    "notes": "For roof repair"
  }
  ```
- **Response (`201 Created`)**:
  ```json
  {
    "donationId": "019...",
    "trackingCode": "SPBP-8K4M-9X2P",
    "checkoutUrl": "https://checkout.paymongo.com/...",
    "status": "PENDING_PAYMENT"
  }
  ```

### `POST /api/public/donations/manual-bank`
Submits a manual bank transfer donation (`PENDING_VERIFICATION`) with a proof-of-payment attachment (`multipart/form-data`, max 10 MB, JPEG/PNG/WebP/PDF verified by magic bytes).

- **Response (`201 Created`)**:
  ```json
  {
    "donationId": "019...",
    "trackingCode": "SPBP-7R2N-4Q9L",
    "status": "PENDING_VERIFICATION"
  }
  ```

### `POST /api/public/pledges`
Registers a recurring pledge commitment (generates tracking code + confirmation email).

- **Request**: `{ fundId, donorName, donorEmail, donorPhone?, amountCentavos, frequency, startDate, endDate? }`
- **Response (`201 Created`)**: `{ pledgeId, trackingCode, status: "ACTIVE" }`

### `POST /api/webhooks/payments/[provider]`
Receives signed webhooks from `paymongo` or `xendit`.

- **Security**: Verifies provider HMAC signature (`Paymongo-Signature` / `x-callback-token`) against raw request body; rejects invalid signatures with `401`.
- **Idempotency**: Inserts `(provider, provider_event_id)` into `payment_webhook_events` inside the confirmation transaction. Duplicate deliveries return `200 OK` with `{ duplicate: true }` and produce zero side effects.
- **On Paid Event**: Marks `donations.status = 'CONFIRMED'`, locks `document_sequences('OR', 'cloud', phtYear)`, issues `WEB-YYYY-NNNNNN` Official Receipt with HMAC QR token, writes `INCOME` `ledger_entries` row, emits `sync_outbox` events, and enqueues `DONATION_RECEIPT` email in `notification_outbox`.

---

## 2. Mass Schedules, Intentions & Live Streaming

### `GET /api/public/masses/schedules`
Returns active recurring and upcoming special Mass schedules in `Asia/Manila` (`UTC+8`).

### `GET /api/public/livestream`
Returns the current `LIVE` session (if any, driving the site-wide "Live Now" indicator), upcoming `SCHEDULED` streams, and paginated `ARCHIVED` Mass recordings. Embed URLs are strictly pre-sanitized YouTube/Facebook embed URLs.

### `POST /api/public/mass-intentions`
Submits a Mass intention request (`PENDING_APPROVAL`). If `stipendCentavos > 0`, returns either a gateway `checkoutUrl` or accepts a manual bank transfer proof upload; if `stipendCentavos === 0`, immediately queues `PENDING_APPROVAL`.

- **Request**: `{ massScheduleId?, targetMassDate, targetMassTime, intentionType, offeredFor, requestedByName, requestedByEmail?, stipendCentavos, paymentMethod? }`
- **Response (`201 Created`)**: `{ intentionId, trackingCode, status: "PENDING_APPROVAL", checkoutUrl?: string }`

---

## 3. Sacramental & Facility Requests

### `POST /api/public/sacraments/requests`
Submits a sacramental booking or certificate-copy request (`multipart/form-data` for optional confidential document uploads such as PSA certificates/IDs).

- **Invariant**: MUST create record with `status = 'PENDING_APPROVAL'` and `confirmed_slot = NULL`. Never locks a calendar slot.
- **Privacy**: Uploaded files tagged `CONFIDENTIAL` are AES-256-GCM envelope-encrypted immediately upon receipt before writing to object storage.
- **Response (`201 Created`)**: `{ requestId, trackingCode, status: "PENDING_APPROVAL" }`

### `GET /api/public/facilities`
Returns active public-bookable facilities and public parish calendar events (`parish_events` where `is_public = true`, plus anonymized busy slot indicators for transparency without revealing private personal info).

### `POST /api/public/facilities/reservations`
Submits a hall/chapel reservation request (`status = 'PENDING_APPROVAL'`, `confirmed_slot = NULL`).

- **Response (`201 Created`)**: `{ reservationId, trackingCode, status: "PENDING_APPROVAL" }`

---

## 4. Public Tracking & QR Verification

### `GET /api/public/track/[trackingCode]`
Looks up any public submission (Donation, Pledge, Mass Intention, Sacramental Request, Facility Reservation) by its unguessable tracking code.

- **Security**: Rate-limited per IP; returns `404` on unknown codes without distinguishing entity types. NEVER returns confidential uploaded files, internal `staff_notes`, or other parishioners' data.
- **Response (`200 OK`)**:
  ```json
  {
    "entityType": "SACRAMENTAL_REQUEST",
    "trackingCode": "SPBP-8K4M-9X2P",
    "title": "Baptism Request",
    "status": "APPROVED",
    "publicStatusNote": "Approved for Dec 12, 2026 at 10:00 AM PHT.",
    "submittedAt": "2026-11-30T08:15:00Z",
    "updatedAt": "2026-11-30T10:02:00Z",
    "receiptPdfUrl": "/api/public/track/SPBP-8K4M-9X2P/receipt.pdf"
  }
  ```

### `GET /api/public/track/[trackingCode]/receipt.pdf`
Streams the Official Receipt PDF if the tracked transaction has an issued Official Receipt (`Content-Type: application/pdf`).

### `GET /api/public/verify/[token]`
Public QR verification endpoint (also rendered as a web page at `/verify/[token]`) for Official Receipts and Sacramental Certificates.

- **Response (`200 OK`)**:
  ```json
  {
    "documentType": "OFFICIAL_RECEIPT",
    "documentNumber": "LOC-2026-000042",
    "status": "VALID",
    "issuedAtPht": "2026-11-30 14:22 PHT",
    "summary": {
      "fundName": "Building Fund",
      "amountFormatted": "PHP 1,000.00",
      "payerDisplay": "J*** D*** C***"
    }
  }
  ```
- If voided or revoked, `status` returns `"VOIDED"` or `"REVOKED"` with `statusChangedAtPht` clearly highlighted so tampered/cancelled documents are immediately detected.
