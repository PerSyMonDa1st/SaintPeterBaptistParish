# Autonomous MariBank QR Ph Email Verification Setup

SPBP verifies MariBank QR Ph / InstaPay donations and Mass stipends automatically without manual screenshots or merchant gateway webhooks.

## How It Works
1. A donor submits `/give` or `/masses` (with a stipend). SPBP reserves a **unique centavo amount** (e.g., `₱500.37` for a `₱500` offering) for 30 minutes (`PAYMENT_SESSION_TTL_MINUTES`) and renders your MariBank QR Ph (pre-filled with the exact amount when `MARIBANK_QRPH_BASE_PAYLOAD` is configured).
2. When the transfer lands in MariBank, `alerts@maribank.com.ph` emails your Gmail inbox.
3. **Google Apps Script** (Option A, runs every 1 minute) forwards the email + `Authentication-Results` headers signed with HMAC-SHA256 to `POST /api/webhooks/bank-email`.
4. SPBP verifies HMAC + SPF + DKIM (`maribank.com.ph`), parses the exact PHP amount, reference number, and receiving account last 4 digits, stores it in `inbound_bank_credits`, and automatically confirms the matching checkout, issues a gapless `WEB-` Official Receipt, updates the Donation Tracker, and confirms the Mass Intention.
5. If a donor sends a flat amount (e.g., `₱500.00` instead of `₱500.37`) or pays after expiry, `/track` provides a **Self-Service Reference Claim** form (`POST /api/public/payments/[trackingCode]/claim`) that adjusts the record to MariBank's actual received amount and confirms automatically.

---

## 1. Environment Variables (`.env.local` & Vercel)

Generate a random 64-character hex secret for `BANK_EMAIL_WEBHOOK_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Configure in Vercel (Production & Preview) and local dev as needed:

- `BANK_EMAIL_WEBHOOK_SECRET` — same random secret configured in Apps Script
- `MARIBANK_ALERT_SENDER` — `alerts@maribank.com.ph`
- `MARIBANK_DKIM_DOMAINS` — `maribank.com.ph`
- `MARIBANK_EMAIL_REQUIRE_DKIM` — `true`
- `MARIBANK_ACCOUNT_LAST4` — last 4 digits of the receiving MariBank account (`2400`)
- `MARIBANK_QRPH_BASE_PAYLOAD` — raw EMVCo QR Ph payload decoded from your MariBank QR image
- `PAYMENT_SESSION_TTL_MINUTES` — `30`
- `MASS_INTENTION_CUTOFF_MINUTES` — `120`

---

## 2. Database Migration

Apply migrations (`0009_phase0_phase1_integrity.sql` if pending, and `0010_maribank_email_payments.sql`):

```bash
npm run db:migrate
```

---

## 3. Install the Google Apps Script Forwarder (Option A)

1. Open [script.google.com](https://script.google.com) under the Gmail account receiving MariBank alerts and create a **New project**.
2. Paste the contents of [`maribank-email-forwarder.gs`](../scripts/google-apps-script/maribank-email-forwarder.gs) into `Code.gs`.
3. Open **Project Settings → Script Properties** and add:
   - `WEBHOOK_URL` = `https://<your-domain>/api/webhooks/bank-email`
   - `WEBHOOK_SECRET` = `<your BANK_EMAIL_WEBHOOK_SECRET>`
4. Run `testLatestMariBankEmail` once in the editor to authorize Gmail + `UrlFetchApp` permissions and confirm HTTP `200` against your live endpoint.
5. Run `setupOneMinuteTrigger` once to create the 1-minute background trigger.

---

## 4. End-to-End Smoke Test (`₱1.01`)

1. Open `/give` on your live site and submit a `₱1` offering.
2. Scan the generated QR Ph with GCash or MariBank and verify whether the `₱1.xx` amount pre-fills automatically (if a bank app leaves it blank, enter the displayed exact `₱1.xx` manually).
3. Wait up to ~60–90 seconds for Apps Script to forward the MariBank alert email.
4. Confirm `/give` (or `/track`) switches to **Payment Verified**, issues a `WEB-` Official Receipt PDF, and increments the Fund Tracker.

---

## 5. Switching Accounts or Migrating to a Custom Domain Later

- **Switching to a dedicated Parish MariBank account:** Update `MARIBANK_ACCOUNT_LAST4`, `MARIBANK_QRPH_BASE_PAYLOAD`, and replace `public/images/maribank-qr.png`. No code changes required.
- **Migrating to Option B (custom domain):** Set up Cloudflare Email Routing on your domain to auto-forward `alerts@maribank.com.ph` through a Cloudflare Email Worker that signs and `POST`s the same JSON payload to `POST /api/webhooks/bank-email` (reduces confirmation delay from ~30–60s to ~3–5s), then delete the Apps Script trigger.
