import fs from "node:fs";
import path from "node:path";
import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { POST as loginPost } from "@/app/api/admin/auth/login/route";
import { GET as cronNotificationsGet } from "@/app/api/cron/notifications/route";
import { POST as manualBankPost } from "@/app/api/public/donations/manual-bank/route";
import { POST as maribankSessionPost } from "@/app/api/public/donations/maribank-session/route";
import { POST as massIntentionsPost } from "@/app/api/public/mass-intentions/route";
import { POST as pledgesPost } from "@/app/api/public/pledges/route";
import { POST as sacramentsRequestsPost } from "@/app/api/public/sacraments/requests/route";
import { POST as paymentWebhookPost } from "@/app/api/webhooks/payments/[provider]/route";
import { resolveSeedAdminPassword } from "@/db/seed";
import { hasCapability } from "@/lib/auth/rbac";
import { buildSessionCookieOptions } from "@/lib/auth/session";
import { clearClientCache, getCached, invalidateCache, setCached } from "@/lib/client-cache";
import { getEnv, resetEnvCacheForTest } from "@/lib/env";
import { MAX_CENTAVOS } from "@/lib/finance/centavos";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import { createEmailProvider, isEmailDeliveryConfigured, renderEmailTemplate } from "@/lib/notifications/providers";
import { PayMongoAdapter } from "@/lib/payments/paymongo";
import { channelMatchesPaymentProvider, processVerifiedPaymentWebhook } from "@/lib/payments/webhook-handler";
import { XenditAdapter } from "@/lib/payments/xendit";
import {
  checkRateLimit,
  extractClientIp,
  getRateLimitBucketCountForTest,
  MAX_RATE_LIMIT_BUCKETS,
} from "@/lib/rate-limit";
import { buildAttachmentDownloadHeaders } from "@/lib/storage/attachments";
import { middleware } from "@/middleware";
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

  it("rejects placeholder payment webhook secrets, enforces provider/channel/amount binding, and retires manual-bank", async () => {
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
      "PAYMENT_PROVIDER",
      "PAYMONGO_WEBHOOK_SECRET",
      "XENDIT_WEBHOOK_TOKEN",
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

      env.PAYMONGO_WEBHOOK_SECRET = "whsk_replace";
      delete env.XENDIT_WEBHOOK_TOKEN;
      resetEnvCacheForTest();
      expect(() => getEnv()).toThrow(/PAYMONGO_WEBHOOK_SECRET/);

      delete env.PAYMONGO_WEBHOOK_SECRET;
      env.XENDIT_WEBHOOK_TOKEN = "xnd_replace";
      resetEnvCacheForTest();
      expect(() => getEnv()).toThrow(/XENDIT_WEBHOOK_TOKEN/);

      // Adapter-level guard if NODE_ENV=production and placeholder secret reaches adapter directly
      const paymongo = new PayMongoAdapter();
      const xendit = new XenditAdapter();
      expect(() =>
        paymongo.verifyAndParseWebhook("{}", new Headers({ "paymongo-signature": "t=1,te=a" }))
      ).toThrow();
      expect(() =>
        xendit.verifyAndParseWebhook("{}", new Headers({ "x-callback-token": "xnd_replace" }))
      ).toThrow();

      // Amount parsing on verified webhook payloads
      delete env.XENDIT_WEBHOOK_TOKEN;
      env.NODE_ENV = "test";
      env.PAYMENT_PROVIDER = "paymongo";
      env.PAYMONGO_WEBHOOK_SECRET = "whsk_test_secret_value_123456";
      resetEnvCacheForTest();

      const pmBody = JSON.stringify({
        data: {
          id: "evt_amt",
          attributes: {
            type: "checkout_session.payment.paid",
            data: {
              id: "cs_amt",
              attributes: { amount: 50000, metadata: { donationId: uuidv7() } },
            },
          },
        },
      });
      const pmSig = createHmac("sha256", "whsk_test_secret_value_123456")
        .update(`1733120000.${pmBody}`)
        .digest("hex");
      expect(
        paymongo.verifyAndParseWebhook(
          pmBody,
          new Headers({ "paymongo-signature": `t=1733120000,te=${pmSig}` })
        ).amountCentavos
      ).toBe(50000);

      env.XENDIT_WEBHOOK_TOKEN = "xnd_live_token_123456";
      resetEnvCacheForTest();
      const xBody = JSON.stringify({ id: "inv_1", external_id: uuidv7(), status: "PAID", paid_amount: 350.5 });
      expect(
        xendit.verifyAndParseWebhook(xBody, new Headers({ "x-callback-token": "xnd_live_token_123456" }))
          .amountCentavos
      ).toBe(35050);

      // Route rejects disabled provider
      const disabledRes = await paymentWebhookPost(
        new NextRequest("http://localhost:3000/api/webhooks/payments/xendit", {
          method: "POST",
          body: "{}",
        }),
        { params: Promise.resolve({ provider: "xendit" }) }
      );
      expect(disabledRes.status).toBe(403);

      // Channel binding helper
      expect(channelMatchesPaymentProvider("PAYMONGO_GCASH", "paymongo")).toBe(true);
      expect(channelMatchesPaymentProvider("XENDIT", "xendit")).toBe(true);
      expect(channelMatchesPaymentProvider("MANUAL_BANK_TRANSFER", "paymongo")).toBe(false);
      expect(channelMatchesPaymentProvider("MARIBANK_QRPH", "paymongo")).toBe(false);
      expect(channelMatchesPaymentProvider("XENDIT", "paymongo")).toBe(false);

      // Webhook handler refuses channel or amount mismatch before touching confirmPaidDonation
      const makeMockTx = (row: { id: string; channel: string; amountCentavos: number }) =>
        ({
          insert: () => ({
            values: () => ({
              onConflictDoNothing: () => ({
                returning: async () => [{ id: uuidv7() }],
              }),
            }),
          }),
          select: () => ({
            from: () => ({
              where: () => ({
                limit: async () => [row],
              }),
            }),
          }),
        }) as unknown as Parameters<typeof processVerifiedPaymentWebhook>[0];

      const mismatchChannel = await processVerifiedPaymentWebhook(
        makeMockTx({ id: "d1", channel: "MANUAL_BANK_TRANSFER", amountCentavos: 50000 }),
        {
          provider: "paymongo",
          providerEventId: "evt_1",
          eventType: "payment.paid",
          donationId: "d1",
          amountCentavos: 50000,
          paid: true,
          rawPayload: {},
        }
      );
      expect(mismatchChannel).toEqual({ duplicate: false });

      const mismatchAmount = await processVerifiedPaymentWebhook(
        makeMockTx({ id: "d2", channel: "PAYMONGO_GCASH", amountCentavos: 50000 }),
        {
          provider: "paymongo",
          providerEventId: "evt_2",
          eventType: "payment.paid",
          donationId: "d2",
          amountCentavos: 100,
          paid: true,
          rawPayload: {},
        }
      );
      expect(mismatchAmount).toEqual({ duplicate: false });

      // Retired manual-bank endpoint returns 410 Gone
      const retiredRes = await manualBankPost();
      expect(retiredRes.status).toBe(410);
    } finally {
      for (const k of keys) {
        if (prev[k] === undefined) delete env[k];
        else env[k] = prev[k];
      }
      resetEnvCacheForTest();
    }
  });

  it("enforces public pledges upper bounds, multipart file/size limits, idempotency entropy, Resend timeout, and session-create rate limits", async () => {
    const oversizedPledge = await pledgesPost(
      new NextRequest("http://localhost:3000/api/public/pledges", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fundId: uuidv7(),
          donorName: "DoS Tester",
          amountCentavos: MAX_CENTAVOS + 1,
          frequency: "MONTHLY",
          startDate: "2027-01-01",
        }),
      })
    );
    expect(oversizedPledge.status).toBe(400);

    const overflowPledge = await pledgesPost(
      new NextRequest("http://localhost:3000/api/public/pledges", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fundId: uuidv7(),
          donorName: "BigInt Tester",
          amountCentavos: 5_000_000_000_000_000_000,
          frequency: "MONTHLY",
          startDate: "2027-01-01",
        }),
      })
    );
    expect(overflowPledge.status).toBe(400);

    const oversizedHeaderReq = new NextRequest("http://localhost:3000/api/public/sacraments/requests", {
      method: "POST",
      headers: { "content-length": String(50 * 1024 * 1024) },
      body: "stub",
    });
    expect((await sacramentsRequestsPost(oversizedHeaderReq)).status).toBe(413);

    const tooManyFilesForm = new FormData();
    tooManyFilesForm.set("requestKind", "BOOKING");
    tooManyFilesForm.set("sacramentType", "BAPTISM");
    tooManyFilesForm.set("applicantName", "Test Applicant");
    tooManyFilesForm.set("applicantPhone", "09171234567");
    tooManyFilesForm.set("subjectDetails", JSON.stringify({ childName: "Baby" }));
    for (let i = 0; i < 6; i++) {
      tooManyFilesForm.append(
        "documents",
        new File([Buffer.from("%PDF-1.4\n00000")], `doc-${i}.pdf`, { type: "application/pdf" })
      );
    }
    const tooManyRes = await sacramentsRequestsPost(
      new NextRequest("http://localhost:3000/api/public/sacraments/requests", {
        method: "POST",
        body: tooManyFilesForm,
      })
    );
    expect(tooManyRes.status).toBe(400);

    const shortSessionKey = await maribankSessionPost(
      new NextRequest("http://localhost:3000/api/public/donations/maribank-session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fundId: uuidv7(),
          donorName: "Donor",
          baseAmountCentavos: 10000,
          idempotencyKey: "short123",
        }),
      })
    );
    expect(shortSessionKey.status).toBe(400);

    const shortMassKey = await massIntentionsPost(
      new NextRequest("http://localhost:3000/api/public/mass-intentions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          targetMassDate: "2028-07-09",
          targetMassTime: "09:00",
          intentionType: "THANKSGIVING",
          offeredFor: "Family",
          requestedByName: "Maria",
          stipendCentavos: 10000,
          idempotencyKey: "short123",
        }),
      })
    );
    expect(shortMassKey.status).toBe(400);

    // Middleware enforces shared 10/min rate limit across public session-create endpoints
    const testIp = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
    for (let i = 0; i < 10; i++) {
      const targetUrl =
        i % 2 === 0
          ? "http://localhost:3000/api/public/donations/maribank-session"
          : "http://localhost:3000/api/public/mass-intentions";
      const res = middleware(
        new NextRequest(targetUrl, {
          method: "POST",
          headers: { "x-forwarded-for": testIp },
        })
      );
      expect(res.status).not.toBe(429);
    }
    const blockedRes = middleware(
      new NextRequest("http://localhost:3000/api/public/mass-intentions", {
        method: "POST",
        headers: { "x-forwarded-for": testIp },
      })
    );
    expect(blockedRes.status).toBe(429);

    // Resend fetch passes an AbortSignal timeout
    const env = process.env as Record<string, string | undefined>;
    const prevProvider = env.EMAIL_PROVIDER;
    const prevKey = env.RESEND_API_KEY;
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "resend_1" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );
    try {
      env.EMAIL_PROVIDER = "resend";
      env.RESEND_API_KEY = "re_test_key_12345";
      resetEnvCacheForTest();
      const emailProvider = createEmailProvider();
      await emailProvider.sendEmail({
        to: "donor@example.com",
        subject: "Test",
        html: "<p>Test</p>",
        text: "Test",
      });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const callInit = fetchSpy.mock.calls[0]?.[1];
      expect(callInit?.signal).toBeInstanceOf(AbortSignal);
    } finally {
      fetchSpy.mockRestore();
      if (prevProvider === undefined) delete env.EMAIL_PROVIDER;
      else env.EMAIL_PROVIDER = prevProvider;
      if (prevKey === undefined) delete env.RESEND_API_KEY;
      else env.RESEND_API_KEY = prevKey;
      resetEnvCacheForTest();
    }
  });

  it("hardens local-office transport/compose, rate-limit IP/memory bounds, seed passwords, and PDF download CSP sandbox", async () => {
    // #3: Local-office Docker Compose binds MinIO on loopback and removes weak default credential fallbacks
    const composeContent = fs.readFileSync(
      path.resolve(process.cwd(), "docker/docker-compose.local-office.yml"),
      "utf8"
    );
    expect(composeContent).toContain('"127.0.0.1:9000:9000"');
    expect(composeContent).toContain('"127.0.0.1:9001:9001"');
    expect(composeContent).not.toContain("change_me_minio_secret");
    expect(composeContent).not.toContain("change_me_pg_password");

    // #10: Non-loopback HTTP APP_BASE_URL rejected in production even when NODE_ORIGIN=local; HSTS set over HTTPS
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
      env.NODE_ORIGIN = "local";
      env.APP_BASE_URL = "http://192.168.1.50:3000";
      env.DATABASE_URL = "postgres://spbp:StrongProdPass99!@db.internal:5432/spbp_prod";
      env.S3_SECRET_KEY = "StrongProdMinioSecret99!";
      env.FILE_ENCRYPTION_KEY = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
      env.QR_SIGNING_SECRET = "prod-qr-secret-value-over-16-chars";
      env.SYNC_SHARED_SECRET = "prod-sync-secret-value-over-16-chars";
      resetEnvCacheForTest();
      expect(() => getEnv()).toThrow(/non-loopback local-office/);

      env.APP_BASE_URL = "https://office.parish.local";
      resetEnvCacheForTest();
      expect(() => getEnv()).not.toThrow();
    } finally {
      for (const k of keys) {
        if (prev[k] === undefined) delete env[k];
        else env[k] = prev[k];
      }
      resetEnvCacheForTest();
    }

    const httpsMiddlewareRes = middleware(
      new NextRequest("http://localhost:3000/give", {
        headers: { "x-forwarded-proto": "https" },
      })
    );
    expect(httpsMiddlewareRes.headers.get("Strict-Transport-Security")).toContain("max-age=31536000");

    const docMiddlewareRes = middleware(
      new NextRequest("http://localhost:3000/api/admin/documents/01900000-0000-7000-8000-000000000001/download")
    );
    expect(docMiddlewareRes.headers.get("Content-Security-Policy")).toBeNull();

    // #13: Rightmost proxy IP extraction, bounded rate-limit map, and per-email login lockout
    expect(
      extractClientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 198.51.100.7" }))
    ).toBe("198.51.100.7");
    expect(
      extractClientIp(
        new Headers({
          "x-forwarded-for": "1.2.3.4",
          "cf-connecting-ip": "203.0.113.99",
        })
      )
    ).toBe("203.0.113.99");

    const nowMs = Date.now();
    for (let i = 0; i < MAX_RATE_LIMIT_BUCKETS + 200; i++) {
      checkRateLimit(`flood-key-${i}`, 5, 60_000, nowMs);
    }
    expect(getRateLimitBucketCountForTest()).toBeLessThanOrEqual(MAX_RATE_LIMIT_BUCKETS);

    const lockedEmail = "lockout-test@spbp.local";
    for (let i = 0; i < 10; i++) {
      checkRateLimit(`login-email:${lockedEmail}`, 10, 5 * 60_000);
    }
    const lockedRes = await loginPost(
      new NextRequest("http://localhost:3000/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: lockedEmail, password: "wrong-password" }),
      })
    );
    expect(lockedRes.status).toBe(429);

    // #19: Seed script rejects default/weak admin password in production
    expect(() => resolveSeedAdminPassword("production", undefined)).toThrow(/SEED_ADMIN_PASSWORD/);
    expect(() => resolveSeedAdminPassword("production", "ChangeMe123!")).toThrow(/SEED_ADMIN_PASSWORD/);
    expect(() => resolveSeedAdminPassword("production", "short")).toThrow(/SEED_ADMIN_PASSWORD/);
    expect(resolveSeedAdminPassword("production", "StrongProdAdminPass!2026")).toBe(
      "StrongProdAdminPass!2026"
    );
    expect(resolveSeedAdminPassword("development", undefined)).toBe("ChangeMe123!");

    // #20: Attachment downloads force attachment for PDFs and sandboxed CSP with no script execution
    const pdfHeaders = buildAttachmentDownloadHeaders("application/pdf", 'bad"file.pdf');
    expect(pdfHeaders["Content-Disposition"]).toBe('attachment; filename="bad_file.pdf"');
    expect(pdfHeaders["Content-Security-Policy"]).toContain("sandbox;");
    expect(pdfHeaders["Content-Security-Policy"]).toContain("script-src 'none'");
    expect(pdfHeaders["X-Content-Type-Options"]).toBe("nosniff");
    expect(pdfHeaders["Cache-Control"]).toBe("private, no-store");

    const imgHeaders = buildAttachmentDownloadHeaders("image/png", "proof.png");
    expect(imgHeaders["Content-Disposition"]).toBe('inline; filename="proof.png"');
    expect(imgHeaders["Content-Security-Policy"]).toContain("sandbox;");
  });
});
