import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  buildDynamicQrPhPayload,
  computeEmvCrc16,
  deriveScopedIdempotencyKey,
  normalizeBankReference,
  parseMariBankCreditEmail,
  screenIntentionContent,
  verifyBankEmailAuth,
  verifyBankEmailWebhookHmac,
} from "@/lib/payments/maribank-email";

const SAMPLE_MARIBANK_EMAIL = `Hi PARISH ACCOUNT HOLDER,

You have received a fund transfer to your account.

Transaction time: 04 Dec 2026 19:33
Transfer from: MariBank - 4952
Transfer to: PARISH ACCOUNT HOLDER - 2400
Transfer amount: PHP360.00
Reference No: BC550000041766926793

Please save this email as reference for your transaction.

We look forward to serving you again.

Yours Sincerely,
MariBank Philippines`;

function buildSyntheticStaticQr(): string {
  const body =
    "00020101021127390012com.p2pqrpay0111TESTPHM2XXX020412345204601653036085802PH5911TEST PARISH6006Manila6304";
  return `${body}${computeEmvCrc16(body)}`;
}

describe("MariBank Email Reconciliation & QR Ph Utilities", () => {
  it("parses standard MariBank incoming credit alert emails with PHT->UTC conversion", () => {
    const res = parseMariBankCreditEmail(SAMPLE_MARIBANK_EMAIL, "2400");
    expect(res.matched).toBe(true);
    if (!res.matched) return;

    expect(res.credit.provider).toBe("MARIBANK");
    expect(res.credit.amountCentavos).toBe(36000);
    expect(res.credit.referenceNo).toBe("BC550000041766926793");
    expect(res.credit.sourceBank).toBe("MariBank - 4952");
    expect(res.credit.accountLast4).toBe("2400");
    expect(res.credit.transactionAt.toISOString()).toBe("2026-12-04T11:33:00.000Z");
  });

  it("parses cross-bank GCash/InstaPay transfers with commas and normalizes reference numbers", () => {
    const email = `You have received a fund transfer to your account.

Transaction time: 15 Jan 2027 08:05
Transfer from: GCash / G-Xchange - 1234
Transfer to: TEST - 2400
Transfer amount: PHP1,250.37
Reference No: instapay-9988-7766`;

    const res = parseMariBankCreditEmail(email, "2400");
    expect(res.matched).toBe(true);
    if (!res.matched) return;

    expect(res.credit.amountCentavos).toBe(125037);
    expect(res.credit.referenceNo).toBe("INSTAPAY-9988-7766");
    expect(res.credit.sourceBank).toBe("GCash / G-Xchange - 1234");
    expect(res.credit.transactionAt.toISOString()).toBe("2027-01-15T00:05:00.000Z");
    expect(normalizeBankReference(" bc55 0001 ")).toBe("BC550001");
  });

  it("parses external-bank InstaPay notifications using plural 'funds transfer' wording and 6-digit references", () => {
    const email = `Dear MARI SIMON D.,

You have received a funds transfer to your account.

Transaction time: 22 Dec 2026 15:20
Transfer from: BDO - 0315
Transfer to: MARI SIMON D. - 2400
Transfer amount: PHP 100.45
Reference No: 794170

Please save this email as reference for your transaction.`;

    const res = parseMariBankCreditEmail(email, "2400");
    expect(res.matched).toBe(true);
    if (!res.matched) return;

    expect(res.credit.amountCentavos).toBe(10045);
    expect(res.credit.referenceNo).toBe("794170");
    expect(res.credit.sourceBank).toBe("BDO - 0315");
    expect(res.credit.accountLast4).toBe("2400");
    expect(res.credit.transactionAt.toISOString()).toBe("2026-12-22T07:20:00.000Z");
  });

  it("rejects outgoing transfers, OTP emails, non-PHP amounts, and account mismatches", () => {
    const outgoing = SAMPLE_MARIBANK_EMAIL.replace(
      "You have received a fund transfer to your account.",
      "You have sent a fund transfer from your account."
    );
    expect(parseMariBankCreditEmail(outgoing, "2400")).toEqual({
      matched: false,
      reason: "not_incoming_credit",
    });

    expect(parseMariBankCreditEmail("Your MariBank OTP is 123456", "2400")).toEqual({
      matched: false,
      reason: "not_incoming_credit",
    });

    expect(parseMariBankCreditEmail(SAMPLE_MARIBANK_EMAIL, "9999")).toEqual({
      matched: false,
      reason: "account_mismatch",
    });

    const usdEmail = SAMPLE_MARIBANK_EMAIL.replace("PHP360.00", "USD360.00");
    expect(parseMariBankCreditEmail(usdEmail, "2400")).toEqual({
      matched: false,
      reason: "invalid_amount_or_currency",
    });
  });

  it("enforces sender allowlist plus SPF and domain-aligned DKIM verification", () => {
    const foldedAuth =
      "mx.google.com;\n       dkim=pass header.i=@maribank.com.ph header.s=mb1;\n       spf=pass (google.com: domain of alerts@maribank.com.ph)";
    expect(
      verifyBankEmailAuth({
        from: "MariBank PH Alerts <alerts@maribank.com.ph>",
        authResults: foldedAuth,
        allowedSender: "alerts@maribank.com.ph",
        allowedDkimDomains: ["maribank.com.ph"],
        requireDkim: true,
      })
    ).toEqual({ ok: true });

    expect(
      verifyBankEmailAuth({
        from: "MariBank PH Alerts <alerts@maribank.com.ph>",
        authResults: "mx.google.com; dkim=pass header.d=mail.maribank.com.ph; spf=pass",
        allowedSender: "alerts@maribank.com.ph",
        allowedDkimDomains: ["maribank.com.ph"],
        requireDkim: true,
      })
    ).toEqual({ ok: true });

    expect(
      verifyBankEmailAuth({
        from: "Spoof <fake@evil.com>",
        authResults: foldedAuth,
        allowedSender: "alerts@maribank.com.ph",
        allowedDkimDomains: ["maribank.com.ph"],
        requireDkim: true,
      })
    ).toEqual({ ok: false, reason: "sender_mismatch" });

    expect(
      verifyBankEmailAuth({
        from: "alerts@maribank.com.ph",
        authResults: "mx.google.com; dkim=pass header.d=evil.com; spf=pass",
        allowedSender: "alerts@maribank.com.ph",
        allowedDkimDomains: ["maribank.com.ph"],
        requireDkim: true,
      })
    ).toEqual({ ok: false, reason: "dkim_domain_not_verified" });

    expect(
      verifyBankEmailAuth({
        from: "alerts@maribank.com.ph",
        authResults: "mx.google.com; dkim=pass header.d=maribank.com.ph; spf=fail",
        allowedSender: "alerts@maribank.com.ph",
        allowedDkimDomains: ["maribank.com.ph"],
        requireDkim: true,
      })
    ).toEqual({ ok: false, reason: "spf_not_passed" });
  });

  it("verifies HMAC-SHA256 webhook signatures and rejects tampering or replay skew", () => {
    const secret = "test-bank-email-webhook-secret-1234";
    const body = JSON.stringify({ messageId: "msg-1" });
    const nowSec = 1_800_000_000;
    const sig = createHmac("sha256", secret).update(`${nowSec}.${body}`, "utf8").digest("hex");

    const validHeaders = new Headers({
      "x-bank-email-timestamp": String(nowSec),
      "x-bank-email-signature": `sha256=${sig}`,
    });

    expect(() =>
      verifyBankEmailWebhookHmac(validHeaders, body, secret, nowSec + 30)
    ).not.toThrow();

    expect(() =>
      verifyBankEmailWebhookHmac(validHeaders, `${body} `, secret, nowSec + 30)
    ).toThrow();

    expect(() =>
      verifyBankEmailWebhookHmac(validHeaders, body, secret, nowSec + 301)
    ).toThrow();
  });

  it("builds valid dynamic EMVCo QR Ph payloads with recalculated CRC-16 and rejects corrupt base payloads", () => {
    const baseQr = buildSyntheticStaticQr();
    const dynamicQr = buildDynamicQrPhPayload(baseQr, 50037);

    expect(dynamicQr).toContain("010212");
    expect(dynamicQr).toContain("53036085406500.37");
    const bodyWithoutCrc = dynamicQr.slice(0, -4);
    expect(dynamicQr.slice(-4)).toBe(computeEmvCrc16(bodyWithoutCrc));

    const corruptQr = `${baseQr.slice(0, -4)}0000`;
    expect(() => buildDynamicQrPhPayload(corruptQr, 50037)).toThrow();
  });

  it("screens Mass intention text cleanly across EN/TL/BCL while flagging URLs and abuse", () => {
    expect(screenIntentionContent("For the soul of Juan Dela Cruz — Maria Clara")).toEqual({
      flagged: false,
    });
    expect(
      screenIntentionContent("Pagpasalamat kan pamilya Santos asin marhay na salud")
    ).toEqual({
      flagged: false,
    });
    expect(screenIntentionContent("Visit https://spam.example.com now").flagged).toBe(true);
    expect(screenIntentionContent("What the fuck is this").flagged).toBe(true);
  });

  it("rejects concatenated/untrusted Authentication-Results, spoofed SPF domains, DMARC failures, and multi-address From headers", () => {
    expect(
      verifyBankEmailAuth({
        from: "alerts@maribank.com.ph",
        authResults:
          "mx.google.com; spf=fail; dkim=none; forged.example; spf=pass; dkim=pass header.d=maribank.com.ph",
        allowedSender: "alerts@maribank.com.ph",
        allowedDkimDomains: ["maribank.com.ph"],
        requireDkim: true,
      })
    ).toEqual({ ok: false, reason: "malformed_or_multiple_auth_results" });

    expect(
      verifyBankEmailAuth({
        from: "alerts@maribank.com.ph",
        authResults: "forged.example; dkim=pass header.d=maribank.com.ph; spf=pass",
        allowedSender: "alerts@maribank.com.ph",
        allowedDkimDomains: ["maribank.com.ph"],
        requireDkim: true,
      })
    ).toEqual({ ok: false, reason: "untrusted_authserv_id" });

    expect(
      verifyBankEmailAuth({
        from: "alerts@maribank.com.ph",
        authResults:
          "mx.google.com; dkim=pass header.d=maribank.com.ph; spf=pass smtp.mailfrom=bounce@evil.com",
        allowedSender: "alerts@maribank.com.ph",
        allowedDkimDomains: ["maribank.com.ph"],
        requireDkim: true,
      })
    ).toEqual({ ok: false, reason: "spf_domain_not_verified" });

    expect(
      verifyBankEmailAuth({
        from: "alerts@maribank.com.ph",
        authResults:
          "mx.google.com; dkim=pass header.d=maribank.com.ph; spf=pass; dmarc=fail",
        allowedSender: "alerts@maribank.com.ph",
        allowedDkimDomains: ["maribank.com.ph"],
        requireDkim: true,
      })
    ).toEqual({ ok: false, reason: "dmarc_failed" });

    expect(
      verifyBankEmailAuth({
        from: "MariBank <alerts@maribank.com.ph>, Evil <spoof@evil.com>",
        authResults: "mx.google.com; dkim=pass header.d=maribank.com.ph; spf=pass",
        allowedSender: "alerts@maribank.com.ph",
        allowedDkimDomains: ["maribank.com.ph"],
        requireDkim: true,
      })
    ).toEqual({ ok: false, reason: "sender_mismatch" });

    expect(
      verifyBankEmailAuth({
        from: "alerts@maribank.com.ph, <evil@evil.com>",
        authResults: "mx.google.com; dkim=pass header.d=maribank.com.ph; spf=pass",
        allowedSender: "alerts@maribank.com.ph",
        allowedDkimDomains: ["maribank.com.ph"],
        requireDkim: true,
      })
    ).toEqual({ ok: false, reason: "sender_mismatch" });
  });

  it("flags zero-width and combining-diacritic evasion in screenIntentionContent while preserving accented names", () => {
    expect(screenIntentionContent("Niño Santos — Peñafrancia")).toEqual({ flagged: false });
    expect(screenIntentionContent("For f\u200Buck sake")).toEqual({
      flagged: true,
      reason: "profanity_or_abuse",
    });
    expect(screenIntentionContent("Check https:\u200B//example.test now")).toEqual({
      flagged: true,
      reason: "contains_url",
    });
    expect(screenIntentionContent("What s\u0301hit is this")).toEqual({
      flagged: true,
      reason: "profanity_or_abuse",
    });
    expect(screenIntentionContent("a\u200Baaaaaaaaaaa")).toEqual({
      flagged: true,
      reason: "repeated_characters",
    });
  });

  it("derives deterministic 64-char SHA-256 scoped idempotency keys bound to endpoint and payload fields", () => {
    const k1 = deriveScopedIdempotencyKey("donation:maribank", "key-1234567890123456", [
      "fund-1",
      10000,
      "Juan",
    ]);
    const k2 = deriveScopedIdempotencyKey("donation:maribank", " key-1234567890123456 ", [
      "fund-1",
      10000,
      "Juan",
    ]);
    const diffScope = deriveScopedIdempotencyKey("mass:maribank", "key-1234567890123456", [
      "fund-1",
      10000,
      "Juan",
    ]);
    const diffField = deriveScopedIdempotencyKey("donation:maribank", "key-1234567890123456", [
      "fund-2",
      10000,
      "Juan",
    ]);

    expect(k1).toMatch(/^[0-9a-f]{64}$/);
    expect(k1).toBe(k2);
    expect(k1).not.toBe(diffScope);
    expect(k1).not.toBe(diffField);
  });

  it("accepts ESP-relayed spf=pass when aligned DMARC and DKIM pass on maribank.com.ph", () => {
    expect(
      verifyBankEmailAuth({
        from: "MariBank Philippines <alerts@maribank.com.ph>",
        authResults:
          "mx.google.com; dkim=pass header.i=@maribank.com.ph header.s=s1; spf=pass (google.com: domain of bounces@em1234.sendgrid.net designates 149.72.1.1 as permitted sender) smtp.mailfrom=bounces@em1234.sendgrid.net; dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=maribank.com.ph",
        allowedSender: "alerts@maribank.com.ph",
        allowedDkimDomains: ["maribank.com.ph"],
        requireDkim: true,
      })
    ).toEqual({ ok: true });

    expect(
      verifyBankEmailAuth({
        from: "alerts@maribank.com.ph",
        authResults:
          "mx.google.com; dkim=pass header.d=maribank.com.ph; spf=pass smtp.mailfrom=bounce@evil.com; dmarc=pass header.from=evil.com",
        allowedSender: "alerts@maribank.com.ph",
        allowedDkimDomains: ["maribank.com.ph"],
        requireDkim: true,
      })
    ).toEqual({ ok: false, reason: "spf_domain_not_verified" });
  });

  it("handles semicolons inside parenthesized Authentication-Results comments", () => {
    expect(
      verifyBankEmailAuth({
        from: "alerts@maribank.com.ph",
        authResults:
          'mx.google.com; dkim=pass header.d=maribank.com.ph; spf=pass (google.com: domain of alerts@maribank.com.ph; relay=1.2.3.4) smtp.mailfrom=alerts@maribank.com.ph; dmarc=pass (p=REJECT; sp=REJECT) header.from=maribank.com.ph',
        allowedSender: "alerts@maribank.com.ph",
        allowedDkimDomains: ["maribank.com.ph"],
        requireDkim: true,
      })
    ).toEqual({ ok: true });
  });

  it("parses multi-line HTML MariBank alert bodies accurately", () => {
    const htmlBody = `<html>
<body>
<p>Hi PARISH ACCOUNT HOLDER,</p>
<p>You have received a fund transfer to your account.</p>
<table>
  <tr><td>Transaction time: 13 Dec 2026 11:20</td></tr>
  <tr><td>Transfer from: MariBank - 2475</td></tr>
  <tr><td>Transfer to: PARISH ACCOUNT HOLDER - 2400</td></tr>
  <tr><td>Transfer amount: PHP50.28</td></tr>
  <tr><td>Reference No: BC550000043000112233</td></tr>
</table>
</body>
</html>`;

    const res = parseMariBankCreditEmail(htmlBody, "2400");
    expect(res.matched).toBe(true);
    if (!res.matched) return;
    expect(res.credit.amountCentavos).toBe(5028);
    expect(res.credit.referenceNo).toBe("BC550000043000112233");
    expect(res.credit.accountLast4).toBe("2400");
    expect(res.credit.transactionAt.toISOString()).toBe("2026-12-13T03:20:00.000Z");
  });
});
