import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET as cronNotificationsGet } from "@/app/api/cron/notifications/route";
import { hasCapability } from "@/lib/auth/rbac";
import { buildSessionCookieOptions } from "@/lib/auth/session";
import { clearClientCache, getCached, invalidateCache, setCached } from "@/lib/client-cache";
import { getEnv, resetEnvCacheForTest } from "@/lib/env";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import { isEmailDeliveryConfigured, renderEmailTemplate } from "@/lib/notifications/providers";
import { PayMongoAdapter } from "@/lib/payments/paymongo";
import { XenditAdapter } from "@/lib/payments/xendit";
import {
  decryptBufferEnvelope,
  detectAllowedMimeFromMagicBytes,
  encryptBufferEnvelope,
  getMaxAttachmentBytes,
} from "@/lib/storage/crypto";
import { shouldAutoCreateBucket } from "@/lib/storage/s3";
import {
  phtDateBoundaryToUtc,
  phtLocalToUtc,
  toPhtDateString,
  toPhtFiscalYear,
} from "@/lib/time";
import { createVerificationToken, isValidVerificationTokenSignature } from "@/lib/verify-token";

describe("Phase 2 Foundational Invariants", () => {
  it("computes Asia/Manila dates and fiscal year accurately around UTC midnight", () => {
    // 2026-12-31 16:30 UTC is 2027-01-01 00:30 Asia/Manila
    const newYearManila = new Date("2026-12-31T16:30:00.000Z");
    expect(toPhtDateString(newYearManila)).toBe("2027-01-01");
    expect(toPhtFiscalYear(newYearManila)).toBe(2027);

    const startUtc = phtDateBoundaryToUtc("2026-11-30", "start");
    expect(startUtc.toISOString()).toBe("2026-11-29T16:00:00.000Z");

    const localSlot = phtLocalToUtc("2026-12-19", "10:00");
    expect(localSlot.toISOString()).toBe("2026-12-19T02:00:00.000Z");
  });

  it("generates monotonic RFC 9562 UUIDv7 and high-entropy tracking codes", () => {
    const id1 = uuidv7();
    const id2 = uuidv7();
    expect(id1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(id2).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

    const code = generateTrackingCode();
    expect(code).toMatch(/^SPBP-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
  });

  it("signs and verifies QR verification tokens in constant time", () => {
    const token = createVerificationToken("OR", uuidv7());
    expect(token.length).toBeLessThanOrEqual(96);
    expect(isValidVerificationTokenSignature(token)).toBe(true);
    const tampered = token.slice(0, -1) + (token.endsWith("X") ? "Y" : "X");
    expect(isValidVerificationTokenSignature(tampered)).toBe(false);
  });

  it("enforces least-privilege 5-role RBAC permission matrix", () => {
    expect(hasCapability("SUPER_ADMIN", "staff:manage")).toBe(true);
    expect(hasCapability("PARISH_PRIEST", "receipts:void")).toBe(true);
    expect(hasCapability("PARISH_PRIEST", "staff:manage")).toBe(false);
    expect(hasCapability("SECRETARY_STAFF", "sacraments:confidential_docs")).toBe(true);
    expect(hasCapability("SECRETARY_STAFF", "receipts:void")).toBe(false);
    expect(hasCapability("TREASURER_FINANCE", "finance:reports")).toBe(true);
    expect(hasCapability("TREASURER_FINANCE", "sacraments:confidential_docs")).toBe(false);
    expect(hasCapability("MINISTRY_LEAD", "finance:reports")).toBe(false);
    expect(hasCapability("MINISTRY_LEAD", "sacraments:confidential_docs")).toBe(false);
    expect(hasCapability("MINISTRY_LEAD", "registry:own_ministry")).toBe(true);
  });

  it("encrypts and decrypts confidential files with AES-256-GCM envelope encryption", () => {
    const sample = Buffer.from("%PDF-1.7 confidential PSA birth certificate bytes");
    const encrypted = encryptBufferEnvelope(sample);
    expect(encrypted.ciphertext.equals(sample)).toBe(false);
    const decrypted = decryptBufferEnvelope(
      encrypted.ciphertext,
      encrypted.wrappedDek,
      encrypted.encryptionIv,
      encrypted.encryptionTag
    );
    expect(decrypted.equals(sample)).toBe(true);
  });

  it("validates uploaded file MIME types strictly from magic bytes", () => {
    expect(detectAllowedMimeFromMagicBytes(Buffer.from("%PDF-1.5\n00000000"))).toBe("application/pdf");
    expect(
      detectAllowedMimeFromMagicBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))
    ).toBe("image/png");
    expect(detectAllowedMimeFromMagicBytes(Buffer.from("<script>alert(1)</script>"))).toBeNull();
  });

  it("derives session cookie secure flag from APP_BASE_URL scheme rather than NODE_ENV", () => {
    const env = process.env as Record<string, string | undefined>;
    const keys = [
      "NODE_ENV",
      "NODE_ORIGIN",
      "APP_BASE_URL",
      "DATABASE_URL",
      "S3_SECRET_KEY",
      "FILE_ENCRYPTION_KEY",
      "QR_SIGNING_SECRET",
      "SYNC_SHARED_SECRET",
    ] as const;
    const prev = Object.fromEntries(keys.map((k) => [k, env[k]]));
    try {
      env.NODE_ENV = "production";
      env.DATABASE_URL = "postgres://spbp:StrongProdPass99!@db.internal:5432/spbp_prod";
      env.S3_SECRET_KEY = "StrongProdMinioSecret99!";
      env.FILE_ENCRYPTION_KEY = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
      env.QR_SIGNING_SECRET = "prod-qr-secret-value-over-16-chars";
      env.SYNC_SHARED_SECRET = "prod-sync-secret-value-over-16-chars";

      env.NODE_ORIGIN = "local";
      env.APP_BASE_URL = "http://localhost:3001";
      resetEnvCacheForTest();
      const localOpts = buildSessionCookieOptions(new Date(Date.now() + 60_000));
      expect(localOpts.secure).toBe(false);
      expect(localOpts.httpOnly).toBe(true);
      expect(localOpts.sameSite).toBe("lax");

      env.NODE_ORIGIN = "cloud";
      env.APP_BASE_URL = "https://parish.example.com";
      resetEnvCacheForTest();
      const httpsOpts = buildSessionCookieOptions(new Date(Date.now() + 60_000));
      expect(httpsOpts.secure).toBe(true);
    } finally {
      for (const k of keys) {
        if (prev[k] === undefined) delete env[k];
        else env[k] = prev[k];
      }
      resetEnvCacheForTest();
    }
  });

  it("fails fast in production runtime when default/placeholder secrets are present, but allows phase-production-build and rotated secrets", () => {
    const env = process.env as Record<string, string | undefined>;
    const keys = [
      "NODE_ENV",
      "NEXT_PHASE",
      "NODE_ORIGIN",
      "APP_BASE_URL",
      "DATABASE_URL",
      "S3_SECRET_KEY",
      "FILE_ENCRYPTION_KEY",
      "QR_SIGNING_SECRET",
      "SYNC_SHARED_SECRET",
    ] as const;
    const prev = Object.fromEntries(keys.map((k) => [k, env[k]]));
    try {
      env.NODE_ENV = "production";
      delete env.NEXT_PHASE;
      env.NODE_ORIGIN = "cloud";
      env.APP_BASE_URL = "http://insecure-cloud.example.com";
      env.DATABASE_URL = "postgres://spbp:spbp_dev_password@localhost:5433/spbp_cloud";
      env.S3_SECRET_KEY = "spbp_minio_password";
      env.FILE_ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
      env.QR_SIGNING_SECRET = "dev-qr-signing-secret-change-in-production";
      env.SYNC_SHARED_SECRET = "replace-with-64-char-random-secret";
      resetEnvCacheForTest();
      expect(() => getEnv()).toThrow(/Unsafe production configuration/);

      env.NEXT_PHASE = "phase-production-build";
      resetEnvCacheForTest();
      expect(() => getEnv()).not.toThrow();

      delete env.NEXT_PHASE;
      env.APP_BASE_URL = "https://parish.example.com";
      env.DATABASE_URL = "postgres://spbp:StrongProdPass99!@db.internal:5432/spbp_prod";
      env.S3_SECRET_KEY = "StrongProdMinioSecret99!";
      env.FILE_ENCRYPTION_KEY = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
      env.QR_SIGNING_SECRET = "prod-qr-secret-value-over-16-chars";
      env.SYNC_SHARED_SECRET = "prod-sync-secret-value-over-16-chars";
      resetEnvCacheForTest();
      expect(() => getEnv()).not.toThrow();
    } finally {
      for (const k of keys) {
        if (prev[k] === undefined) delete env[k];
        else env[k] = prev[k];
      }
      resetEnvCacheForTest();
    }
  });

  it("blocks mock PayMongo/Xendit checkout fallback in production runtime when API keys are missing or placeholders", async () => {
    const env = process.env as Record<string, string | undefined>;
    const keys = [
      "NODE_ENV",
      "NODE_ORIGIN",
      "APP_BASE_URL",
      "DATABASE_URL",
      "S3_SECRET_KEY",
      "FILE_ENCRYPTION_KEY",
      "QR_SIGNING_SECRET",
      "SYNC_SHARED_SECRET",
      "PAYMONGO_SECRET_KEY",
      "XENDIT_SECRET_KEY",
    ] as const;
    const prev = Object.fromEntries(keys.map((k) => [k, env[k]]));
    try {
      env.NODE_ENV = "production";
      env.NODE_ORIGIN = "cloud";
      env.APP_BASE_URL = "https://parish.example.com";
      env.DATABASE_URL = "postgres://spbp:StrongProdPass99!@db.internal:5432/spbp_prod";
      env.S3_SECRET_KEY = "StrongProdMinioSecret99!";
      env.FILE_ENCRYPTION_KEY = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
      env.QR_SIGNING_SECRET = "prod-qr-secret-value-over-16-chars";
      env.SYNC_SHARED_SECRET = "prod-sync-secret-value-over-16-chars";
      env.PAYMONGO_SECRET_KEY = "sk_test_replace";
      delete env.XENDIT_SECRET_KEY;
      resetEnvCacheForTest();

      const paymongo = new PayMongoAdapter();
      const xendit = new XenditAdapter();
      const sampleReq = {
        donationId: uuidv7(),
        trackingCode: "SPBP-TEST-TEST-TEST-TEST",
        donorName: "Test Donor",
        amountCentavos: 10000,
        paymentMethod: "GCASH" as const,
        description: "Test Donation",
        successUrl: "https://parish.example.com/give/success",
        cancelUrl: "https://parish.example.com/give",
      };

      await expect(paymongo.createCheckoutSession(sampleReq)).rejects.toThrow(
        /not configured for production/
      );
      await expect(xendit.createCheckoutSession(sampleReq)).rejects.toThrow(
        /not configured for production/
      );
    } finally {
      for (const k of keys) {
        if (prev[k] === undefined) delete env[k];
        else env[k] = prev[k];
      }
      resetEnvCacheForTest();
    }
  });

  it("parses boolean env strings accurately and defaults S3 bucket auto-create safely", () => {
    const env = process.env as Record<string, string | undefined>;
    const keys = [
      "NODE_ENV",
      "NODE_ORIGIN",
      "APP_BASE_URL",
      "DATABASE_URL",
      "S3_SECRET_KEY",
      "FILE_ENCRYPTION_KEY",
      "QR_SIGNING_SECRET",
      "SYNC_SHARED_SECRET",
      "S3_FORCE_PATH_STYLE",
      "S3_AUTO_CREATE_BUCKET",
    ] as const;
    const prev = Object.fromEntries(keys.map((k) => [k, env[k]]));
    try {
      delete env.S3_FORCE_PATH_STYLE;
      delete env.S3_AUTO_CREATE_BUCKET;
      resetEnvCacheForTest();
      let parsed = getEnv();
      expect(parsed.S3_FORCE_PATH_STYLE).toBe(true);
      expect(parsed.S3_AUTO_CREATE_BUCKET).toBeUndefined();
      expect(shouldAutoCreateBucket(parsed)).toBe(true);

      env.S3_FORCE_PATH_STYLE = "false";
      env.S3_AUTO_CREATE_BUCKET = "0";
      resetEnvCacheForTest();
      parsed = getEnv();
      expect(parsed.S3_FORCE_PATH_STYLE).toBe(false);
      expect(parsed.S3_AUTO_CREATE_BUCKET).toBe(false);
      expect(shouldAutoCreateBucket(parsed)).toBe(false);

      env.S3_FORCE_PATH_STYLE = "0";
      env.S3_AUTO_CREATE_BUCKET = "true";
      resetEnvCacheForTest();
      parsed = getEnv();
      expect(parsed.S3_FORCE_PATH_STYLE).toBe(false);
      expect(parsed.S3_AUTO_CREATE_BUCKET).toBe(true);
      expect(shouldAutoCreateBucket(parsed)).toBe(true);

      delete env.S3_AUTO_CREATE_BUCKET;
      env.NODE_ENV = "production";
      env.NODE_ORIGIN = "cloud";
      env.APP_BASE_URL = "https://parish.example.com";
      env.DATABASE_URL = "postgres://spbp:StrongProdPass99!@db.internal:5432/spbp_prod";
      env.S3_SECRET_KEY = "StrongProdMinioSecret99!";
      env.FILE_ENCRYPTION_KEY = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
      env.QR_SIGNING_SECRET = "prod-qr-secret-value-over-16-chars";
      env.SYNC_SHARED_SECRET = "prod-sync-secret-value-over-16-chars";
      resetEnvCacheForTest();
      parsed = getEnv();
      expect(shouldAutoCreateBucket(parsed)).toBe(false);
    } finally {
      for (const k of keys) {
        if (prev[k] === undefined) delete env[k];
        else env[k] = prev[k];
      }
      resetEnvCacheForTest();
    }
  });

  it("caps upload size to 4 MB on Vercel unless MAX_ATTACHMENT_MB overrides it", () => {
    const env = process.env as Record<string, string | undefined>;
    const keys = ["VERCEL", "MAX_ATTACHMENT_MB"] as const;
    const prev = Object.fromEntries(keys.map((k) => [k, env[k]]));
    try {
      delete env.VERCEL;
      delete env.MAX_ATTACHMENT_MB;
      resetEnvCacheForTest();
      expect(getMaxAttachmentBytes()).toBe(10 * 1024 * 1024);

      env.VERCEL = "1";
      resetEnvCacheForTest();
      expect(getMaxAttachmentBytes()).toBe(4 * 1024 * 1024);

      env.MAX_ATTACHMENT_MB = "8";
      resetEnvCacheForTest();
      expect(getMaxAttachmentBytes()).toBe(8 * 1024 * 1024);
    } finally {
      for (const k of keys) {
        if (prev[k] === undefined) delete env[k];
        else env[k] = prev[k];
      }
      resetEnvCacheForTest();
    }
  });

  it("rejects placeholder CRON_SECRET in production and guards /api/cron/notifications", async () => {
    const env = process.env as Record<string, string | undefined>;
    const keys = [
      "NODE_ENV",
      "NODE_ORIGIN",
      "APP_BASE_URL",
      "DATABASE_URL",
      "S3_SECRET_KEY",
      "FILE_ENCRYPTION_KEY",
      "QR_SIGNING_SECRET",
      "SYNC_SHARED_SECRET",
      "CRON_SECRET",
    ] as const;
    const prev = Object.fromEntries(keys.map((k) => [k, env[k]]));
    try {
      delete env.CRON_SECRET;
      resetEnvCacheForTest();
      const missingSecretRes = await cronNotificationsGet(
        new NextRequest("http://localhost:3000/api/cron/notifications")
      );
      expect(missingSecretRes.status).toBe(503);

      env.CRON_SECRET = "valid-cron-secret-value-over-16";
      resetEnvCacheForTest();
      const unauthorizedRes = await cronNotificationsGet(
        new NextRequest("http://localhost:3000/api/cron/notifications", {
          headers: { authorization: "Bearer wrong-token" },
        })
      );
      expect(unauthorizedRes.status).toBe(401);

      env.NODE_ENV = "production";
      env.NODE_ORIGIN = "cloud";
      env.APP_BASE_URL = "https://parish.example.com";
      env.DATABASE_URL = "postgres://spbp:StrongProdPass99!@db.internal:5432/spbp_prod";
      env.S3_SECRET_KEY = "StrongProdMinioSecret99!";
      env.FILE_ENCRYPTION_KEY = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
      env.QR_SIGNING_SECRET = "prod-qr-secret-value-over-16-chars";
      env.SYNC_SHARED_SECRET = "prod-sync-secret-value-over-16-chars";
      env.CRON_SECRET = "replace-with-64-char-random-secret";
      resetEnvCacheForTest();
      expect(() => getEnv()).toThrow(/CRON_SECRET/);
    } finally {
      for (const k of keys) {
        if (prev[k] === undefined) delete env[k];
        else env[k] = prev[k];
      }
      resetEnvCacheForTest();
    }
  });

  it("maps Neon AWS_* object-storage env vars and DATABASE_URL_UNPOOLED cleanly", () => {
    const env = process.env as Record<string, string | undefined>;
    const keys = [
      "DATABASE_URL_UNPOOLED",
      "AWS_ENDPOINT_URL_S3",
      "AWS_REGION",
      "AWS_ACCESS_KEY_ID",
      "AWS_SECRET_ACCESS_KEY",
      "S3_ENDPOINT",
      "S3_REGION",
      "S3_BUCKET",
      "S3_ACCESS_KEY",
      "S3_SECRET_KEY",
      "S3_AUTO_CREATE_BUCKET",
    ] as const;
    const prev = Object.fromEntries(keys.map((k) => [k, env[k]]));
    try {
      for (const k of keys) delete env[k];
      env.DATABASE_URL_UNPOOLED = "postgres://user:pass@ep-direct.ap-southeast-1.aws.neon.tech/neondb?sslmode=require";
      env.AWS_ENDPOINT_URL_S3 = "https://storage.ap-southeast-1.neon.tech";
      env.AWS_REGION = "ap-southeast-1";
      env.AWS_ACCESS_KEY_ID = "neon_key_id";
      env.AWS_SECRET_ACCESS_KEY = "neon_secret_key";
      resetEnvCacheForTest();

      const parsed = getEnv();
      expect(parsed.DATABASE_URL_UNPOOLED).toContain("ep-direct");
      expect(parsed.S3_ENDPOINT).toBe("https://storage.ap-southeast-1.neon.tech");
      expect(parsed.S3_REGION).toBe("ap-southeast-1");
      expect(parsed.S3_BUCKET).toBe("uploads");
      expect(parsed.S3_ACCESS_KEY).toBe("neon_key_id");
      expect(parsed.S3_SECRET_KEY).toBe("neon_secret_key");
      expect(parsed.S3_FORCE_PATH_STYLE).toBe(true);
      expect(shouldAutoCreateBucket(parsed)).toBe(false);
    } finally {
      for (const k of keys) {
        if (prev[k] === undefined) delete env[k];
        else env[k] = prev[k];
      }
      resetEnvCacheForTest();
    }
  });

  it("verifies PayMongo webhook signatures using live (li) or test (te) signature fields", () => {
    const env = process.env as Record<string, string | undefined>;
    const keys = ["PAYMONGO_SECRET_KEY", "PAYMONGO_WEBHOOK_SECRET"] as const;
    const prev = Object.fromEntries(keys.map((k) => [k, env[k]]));
    const webhookSecret = "whsk_test_secret_value_123456";
    const timestamp = "1733120000";
    const donationId = uuidv7();
    const rawBody = JSON.stringify({
      data: {
        id: "evt_paymongo_123",
        attributes: {
          type: "checkout_session.payment.paid",
          data: {
            id: "cs_paymongo_123",
            attributes: {
              metadata: { donationId },
            },
          },
        },
      },
    });
    const validSig = createHmac("sha256", webhookSecret)
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");

    try {
      const adapter = new PayMongoAdapter();

      env.PAYMONGO_SECRET_KEY = "sk_live_example_key";
      env.PAYMONGO_WEBHOOK_SECRET = webhookSecret;
      resetEnvCacheForTest();

      const liveHeaders = new Headers({
        "paymongo-signature": `t=${timestamp},te=deadbeef,li=${validSig}`,
      });
      const liveEvent = adapter.verifyAndParseWebhook(rawBody, liveHeaders);
      expect(liveEvent.paid).toBe(true);
      expect(liveEvent.donationId).toBe(donationId);
      expect(liveEvent.externalPaymentRef).toBe("cs_paymongo_123");

      env.PAYMONGO_SECRET_KEY = "sk_test_example_key";
      resetEnvCacheForTest();

      const testHeaders = new Headers({
        "paymongo-signature": `t=${timestamp},te=${validSig},li=deadbeef`,
      });
      const testEvent = adapter.verifyAndParseWebhook(rawBody, testHeaders);
      expect(testEvent.paid).toBe(true);
      expect(testEvent.donationId).toBe(donationId);
    } finally {
      for (const k of keys) {
        if (prev[k] === undefined) delete env[k];
        else env[k] = prev[k];
      }
      resetEnvCacheForTest();
    }
  });

  it("detects email provider configuration and escapes HTML in notification templates", () => {
    const env = process.env as Record<string, string | undefined>;
    const keys = [
      "EMAIL_PROVIDER",
      "SMTP_HOST",
      "SMTP_PORT",
      "SMTP_USER",
      "SMTP_PASS",
      "RESEND_API_KEY",
    ] as const;
    const prev = Object.fromEntries(keys.map((k) => [k, env[k]]));

    try {
      env.EMAIL_PROVIDER = "smtp";
      env.SMTP_HOST = "localhost";
      delete env.SMTP_USER;
      delete env.SMTP_PASS;
      resetEnvCacheForTest();
      expect(isEmailDeliveryConfigured()).toBe(false);

      env.EMAIL_PROVIDER = "\tsmtp ";
      env.SMTP_HOST = " smtp.gmail.com\t";
      env.SMTP_PORT = " 465 ";
      env.SMTP_USER = "parish@gmail.com";
      env.SMTP_PASS = "abcd1234efgh5678";
      resetEnvCacheForTest();
      expect(getEnv().EMAIL_PROVIDER).toBe("smtp");
      expect(getEnv().SMTP_HOST).toBe("smtp.gmail.com");
      expect(getEnv().SMTP_PORT).toBe(465);
      expect(isEmailDeliveryConfigured()).toBe(true);

      env.EMAIL_PROVIDER = "resend";
      env.RESEND_API_KEY = "re_replace";
      resetEnvCacheForTest();
      expect(isEmailDeliveryConfigured()).toBe(false);

      env.RESEND_API_KEY = "re_live_1234567890";
      resetEnvCacheForTest();
      expect(isEmailDeliveryConfigured()).toBe(true);

      const rendered = renderEmailTemplate("BOOKING_STATUS_UPDATED", {
        title: "Sacrament <script>",
        trackingCode: "SPBP-123",
        status: "APPROVED",
        note: "See <b>office</b>",
      });
      expect(rendered.html).toContain("&lt;script&gt;");
      expect(rendered.html).toContain("&lt;b&gt;office&lt;/b&gt;");
      expect(rendered.html).not.toContain("<script>");
      expect(rendered.text).toContain("SPBP-123");
      expect(rendered.text).toContain("See <b>office</b>");
    } finally {
      for (const k of keys) {
        if (prev[k] === undefined) delete env[k];
        else env[k] = prev[k];
      }
      resetEnvCacheForTest();
    }
  });

  it("stores, retrieves, prefix-invalidates, and clears client-side SWR cache entries", () => {
    clearClientCache();
    expect(getCached<{ count: number }>("admin:sacraments")).toBeUndefined();

    setCached("admin:sacraments", { count: 4 });
    setCached("admin:sacraments:detail", { ok: true });
    setCached("public:facilities", { list: ["Hall"] });

    expect(getCached<{ count: number }>("admin:sacraments")).toEqual({ count: 4 });
    expect(getCached<{ list: string[] }>("public:facilities")).toEqual({ list: ["Hall"] });

    setCached("admin:sacraments", { count: 7 });
    expect(getCached<{ count: number }>("admin:sacraments")).toEqual({ count: 7 });

    invalidateCache("admin:sacraments");
    expect(getCached("admin:sacraments")).toBeUndefined();
    expect(getCached("admin:sacraments:detail")).toBeUndefined();
    expect(getCached<{ list: string[] }>("public:facilities")).toEqual({ list: ["Hall"] });

    invalidateCache();
    expect(getCached("public:facilities")).toBeUndefined();

    setCached("public:funds", ["General"]);
    clearClientCache();
    expect(getCached("public:funds")).toBeUndefined();
  });
});
