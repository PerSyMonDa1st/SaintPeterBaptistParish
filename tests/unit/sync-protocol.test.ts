import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { POST as syncPushPost } from "@/app/api/sync/push/route";
import { getEnv, resetEnvCacheForTest } from "@/lib/env";
import { uuidv7 } from "@/lib/ids";
import { computeDonationSyncUpdate } from "@/lib/sync/applier";
import {
  resolveBookingSlotSide,
  resolveMutableLww,
  resolvePaymentStatusPrecedence,
  resolveStatusPrecedence,
} from "@/lib/sync/conflicts";
import { signSyncRequest, verifySyncRequestHeaders } from "@/lib/sync/hmac";

describe("US2 Sync Protocol & Conflict Rules", () => {
  it("signs and verifies HMAC sync headers and rejects replay outside 300s skew", () => {
    const nowSec = 1_796_000_000;
    const rawBody = JSON.stringify({ hello: "world" });
    const headersObj = signSyncRequest(
      "POST",
      "/api/sync/push",
      rawBody,
      "spbp-office-local-1",
      String(nowSec),
      "super-secret-sync-key-123456"
    );
    const headers = new Headers(headersObj);

    const verified = verifySyncRequestHeaders(
      headers,
      "POST",
      "/api/sync/push",
      rawBody,
      nowSec + 100,
      "super-secret-sync-key-123456"
    );
    expect(verified.nodeId).toBe("spbp-office-local-1");

    expect(() =>
      verifySyncRequestHeaders(
        headers,
        "POST",
        "/api/sync/push",
        rawBody,
        nowSec + 301,
        "super-secret-sync-key-123456"
      )
    ).toThrow();
  });

  it("enforces deterministic terminal status precedence and LWW rules", () => {
    expect(resolveStatusPrecedence("CONFIRMED", "VOIDED")).toBe("VOIDED");
    expect(resolveStatusPrecedence("VOIDED", "CONFIRMED")).toBe("VOIDED");
    expect(resolveStatusPrecedence("CONFIRMED", "FAILED")).toBe("CONFIRMED");
    expect(resolveStatusPrecedence("CONFIRMED", "EXPIRED")).toBe("CONFIRMED");
    expect(resolveStatusPrecedence("PENDING_APPROVAL", "APPROVED")).toBe("APPROVED");

    const winner = resolveMutableLww(
      { version: 2, updatedAt: new Date("2026-11-30T01:00:00Z"), originNode: "local" },
      { version: 2, updatedAt: new Date("2026-11-30T01:00:00Z"), originNode: "cloud" }
    );
    expect(winner).toBe("local");

    // Equal-rank status precedence uses tie-breaker timestamp and commutes deterministically
    const tOlder = new Date("2026-12-01T08:00:00Z");
    const tNewer = new Date("2026-12-01T09:00:00Z");
    expect(
      resolveStatusPrecedence("CANCELLED", "DECLINED", {
        localUpdatedAt: tOlder,
        remoteUpdatedAt: tNewer,
      })
    ).toBe("DECLINED");
    expect(
      resolveStatusPrecedence("DECLINED", "CANCELLED", {
        localUpdatedAt: tNewer,
        remoteUpdatedAt: tOlder,
      })
    ).toBe("DECLINED");

    // Without timestamps (or identical timestamps), both argument orders converge identically
    const a = resolveStatusPrecedence("CANCELLED", "DECLINED");
    const b = resolveStatusPrecedence("DECLINED", "CANCELLED");
    expect(a).toBe(b);
  });

  it("binds X-Sync-Node-Id and X-Sync-Schema-Version in HMAC, validates push identity/payload, and rejects HTTP CLOUD_SYNC_BASE_URL in production", async () => {
    const nowSec = 1_796_000_000;
    const rawBody = JSON.stringify({ hello: "world" });
    const secret = "super-secret-sync-key-123456";
    const headersObj = signSyncRequest("POST", "/api/sync/push", rawBody, "local-office-1", String(nowSec), secret);

    const mutatedNode = new Headers(headersObj);
    mutatedNode.set("x-sync-node-id", "rogue-node");
    expect(() => verifySyncRequestHeaders(mutatedNode, "POST", "/api/sync/push", rawBody, nowSec + 10, secret)).toThrow();

    const mutatedVer = new Headers(headersObj);
    mutatedVer.set("x-sync-schema-version", "2");
    expect(() => verifySyncRequestHeaders(mutatedVer, "POST", "/api/sync/push", rawBody, nowSec + 10, secret)).toThrow();

    const env = process.env as Record<string, string | undefined>;
    const prevSyncSecret = env.SYNC_SHARED_SECRET;
    const prevCloudSyncUrl = env.CLOUD_SYNC_BASE_URL;
    const prevNodeOrigin = env.NODE_ORIGIN;
    const prevNodeEnv = env.NODE_ENV;
    try {
      env.NODE_ENV = "test";
      env.NODE_ORIGIN = "cloud";
      env.SYNC_SHARED_SECRET = secret;
      resetEnvCacheForTest();

      const validNow = String(Math.floor(Date.now() / 1000));
      const mismatchNodeBody = JSON.stringify({ nodeId: "other-node", events: [] });
      const mismatchNodeRes = await syncPushPost(
        new NextRequest("http://localhost:3000/api/sync/push", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...signSyncRequest("POST", "/api/sync/push", mismatchNodeBody, "local-office-1", validNow, secret),
          },
          body: mismatchNodeBody,
        })
      );
      expect(mismatchNodeRes.status).toBe(403);

      const wrongOriginBody = JSON.stringify({
        nodeId: "local-office-1",
        events: [
          {
            seqId: 1,
            eventId: uuidv7(),
            originNode: "cloud",
            entityType: "funds",
            entityId: uuidv7(),
            operation: "UPSERT",
            schemaVersion: 1,
            payload: { name: "Spoof" },
            createdAt: new Date().toISOString(),
          },
        ],
      });
      const wrongOriginRes = await syncPushPost(
        new NextRequest("http://localhost:3000/api/sync/push", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...signSyncRequest("POST", "/api/sync/push", wrongOriginBody, "local-office-1", validNow, secret),
          },
          body: wrongOriginBody,
        })
      );
      expect(wrongOriginRes.status).toBe(403);

      const badPayloadIdBody = JSON.stringify({
        nodeId: "local-office-1",
        events: [
          {
            seqId: 1,
            eventId: uuidv7(),
            originNode: "local",
            entityType: "funds",
            entityId: uuidv7(),
            operation: "UPSERT",
            schemaVersion: 1,
            payload: { id: uuidv7() },
            createdAt: new Date().toISOString(),
          },
        ],
      });
      const badPayloadIdRes = await syncPushPost(
        new NextRequest("http://localhost:3000/api/sync/push", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...signSyncRequest("POST", "/api/sync/push", badPayloadIdBody, "local-office-1", validNow, secret),
          },
          body: badPayloadIdBody,
        })
      );
      expect(badPayloadIdRes.status).toBe(400);

      // assertProductionEnvSafe enforces https:// on CLOUD_SYNC_BASE_URL
      env.NODE_ENV = "production";
      env.NODE_ORIGIN = "local";
      env.CLOUD_SYNC_BASE_URL = "http://insecure-sync.example.com";
      const prevDb = env.DATABASE_URL;
      const prevS3 = env.S3_SECRET_KEY;
      const prevFek = env.FILE_ENCRYPTION_KEY;
      const prevQr = env.QR_SIGNING_SECRET;
      env.DATABASE_URL = "postgres://spbp:StrongProdPass99!@db.internal:5432/spbp_prod";
      env.S3_SECRET_KEY = "StrongProdMinioSecret99!";
      env.FILE_ENCRYPTION_KEY = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
      env.QR_SIGNING_SECRET = "prod-qr-secret-value-over-16-chars";
      try {
        resetEnvCacheForTest();
        expect(() => getEnv()).toThrow(/CLOUD_SYNC_BASE_URL/);
      } finally {
        if (prevDb === undefined) delete env.DATABASE_URL;
        else env.DATABASE_URL = prevDb;
        if (prevS3 === undefined) delete env.S3_SECRET_KEY;
        else env.S3_SECRET_KEY = prevS3;
        if (prevFek === undefined) delete env.FILE_ENCRYPTION_KEY;
        else env.FILE_ENCRYPTION_KEY = prevFek;
        if (prevQr === undefined) delete env.QR_SIGNING_SECRET;
        else env.QR_SIGNING_SECRET = prevQr;
      }
    } finally {
      if (prevSyncSecret === undefined) delete env.SYNC_SHARED_SECRET;
      else env.SYNC_SHARED_SECRET = prevSyncSecret;
      if (prevCloudSyncUrl === undefined) delete env.CLOUD_SYNC_BASE_URL;
      else env.CLOUD_SYNC_BASE_URL = prevCloudSyncUrl;
      if (prevNodeOrigin === undefined) delete env.NODE_ORIGIN;
      else env.NODE_ORIGIN = prevNodeOrigin;
      if (prevNodeEnv === undefined) delete env.NODE_ENV;
      else env.NODE_ENV = prevNodeEnv;
      resetEnvCacheForTest();
    }
  });

  it("preserves COMPLETED/OFFERED terminal states, booking confirmedSlot locks, payment status, and settled donation amounts", () => {
    expect(resolveStatusPrecedence("COMPLETED", "CANCELLED")).toBe("COMPLETED");
    expect(resolveStatusPrecedence("CANCELLED", "COMPLETED")).toBe("COMPLETED");
    expect(resolveStatusPrecedence("OFFERED", "DECLINED")).toBe("OFFERED");

    expect(resolvePaymentStatusPrecedence("PAID", "PENDING_PAYMENT")).toBe("PAID");
    expect(resolvePaymentStatusPrecedence("PAID", "EXPIRED")).toBe("PAID");
    expect(resolvePaymentStatusPrecedence("PAID", "VOIDED")).toBe("VOIDED");

    // APPROVED + MISSING_REQUIREMENTS (where remote won LWW) must keep local confirmedSlot
    expect(
      resolveBookingSlotSide({
        localStatus: "APPROVED",
        remoteStatus: "MISSING_REQUIREMENTS",
        nextStatus: "APPROVED",
        lwwWinner: "remote",
      })
    ).toBe("local");
    expect(
      resolveBookingSlotSide({
        localStatus: "PENDING_APPROVAL",
        remoteStatus: "APPROVED",
        nextStatus: "APPROVED",
        lwwWinner: "remote",
      })
    ).toBe("remote");
    expect(
      resolveBookingSlotSide({
        localStatus: "APPROVED",
        remoteStatus: "CANCELLED",
        nextStatus: "CANCELLED",
        lwwWinner: "local",
      })
    ).toBe("clear");

    const t1 = new Date("2026-12-01T10:00:00Z");
    const t2 = new Date("2026-12-01T10:05:00Z");
    const confirmedDonation = {
      status: "CONFIRMED",
      amountCentavos: 150000,
      externalPaymentRef: "BC5500001",
      verifiedBy: null,
      verifiedAt: t2,
      paidAt: t2,
      notes: "Adjusted",
      originNode: "cloud" as const,
      updatedAt: t2,
    };

    // Stale EXPIRED event must be completely ignored
    expect(
      computeDonationSyncUpdate(confirmedDonation, {
        status: "EXPIRED",
        amountCentavos: 100025,
        notes: "Old stale note",
        originNode: "local",
        updatedAt: t1,
      })
    ).toBeNull();

    // Stale CONFIRMED event must NOT modify a VOIDED donation
    expect(
      computeDonationSyncUpdate(
        { ...confirmedDonation, status: "VOIDED" },
        { status: "CONFIRMED", amountCentavos: 999, notes: "Stale", originNode: "local", updatedAt: t2 }
      )
    ).toBeNull();

    // VOIDED preserves settled amountCentavos
    const voidedPatch = computeDonationSyncUpdate(confirmedDonation, {
      status: "VOIDED",
      amountCentavos: 100,
      notes: "Receipt voided",
      originNode: "local",
      updatedAt: new Date("2026-12-01T10:10:00Z"),
    });
    expect(voidedPatch).not.toBeNull();
    expect(voidedPatch?.status).toBe("VOIDED");
    expect(voidedPatch?.amountCentavos).toBe(150000);
  });
});
