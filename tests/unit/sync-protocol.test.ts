import { describe, expect, it } from "vitest";
import { resolveMutableLww, resolveStatusPrecedence } from "@/lib/sync/conflicts";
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
    expect(resolveStatusPrecedence("PENDING_APPROVAL", "APPROVED")).toBe("APPROVED");

    const winner = resolveMutableLww(
      { version: 2, updatedAt: new Date("2026-11-30T01:00:00Z"), originNode: "local" },
      { version: 2, updatedAt: new Date("2026-11-30T01:00:00Z"), originNode: "cloud" }
    );
    expect(winner).toBe("local");
  });
});
