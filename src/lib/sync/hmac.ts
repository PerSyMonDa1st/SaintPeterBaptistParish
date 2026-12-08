import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { getEnv } from "@/lib/env";
import { HttpError } from "@/lib/http";

export const MAX_SYNC_SKEW_SECONDS = 300;
export const SYNC_SCHEMA_VERSION = 1;

export function buildSyncCanonicalString(
  method: string,
  path: string,
  timestampSec: string,
  rawBody: string,
  nodeId = "",
  schemaVersion = String(SYNC_SCHEMA_VERSION)
): string {
  const bodyHash = createHash("sha256").update(rawBody).digest("hex");
  return `${method.toUpperCase()}\n${path}\n${timestampSec}\n${nodeId}\n${schemaVersion}\n${bodyHash}`;
}

export function signSyncRequest(
  method: string,
  path: string,
  rawBody: string,
  nodeId = getEnv().NODE_ID,
  timestampSec = Math.floor(Date.now() / 1000).toString(),
  secret = getEnv().SYNC_SHARED_SECRET
): Record<string, string> {
  const versionStr = String(SYNC_SCHEMA_VERSION);
  const canonical = buildSyncCanonicalString(method, path, timestampSec, rawBody, nodeId, versionStr);
  const signature = createHmac("sha256", secret).update(canonical).digest("hex");
  return {
    "X-Sync-Node-Id": nodeId,
    "X-Sync-Timestamp": timestampSec,
    "X-Sync-Schema-Version": versionStr,
    "X-Sync-Signature": signature,
  };
}

export function verifySyncRequestHeaders(
  headers: Headers,
  method: string,
  path: string,
  rawBody: string,
  nowSec = Math.floor(Date.now() / 1000),
  secret = getEnv().SYNC_SHARED_SECRET
): { nodeId: string; schemaVersion: number } {
  const nodeId = headers.get("x-sync-node-id")?.trim() ?? "";
  const tsRaw = headers.get("x-sync-timestamp")?.trim() ?? "";
  const versionRaw = headers.get("x-sync-schema-version")?.trim() ?? "";
  const sig = headers.get("x-sync-signature")?.trim() ?? "";

  if (!nodeId || !tsRaw || !versionRaw || !sig) {
    throw new HttpError(401, "Missing sync authentication headers");
  }
  if (!/^[a-zA-Z0-9._-]{1,64}$/.test(nodeId)) {
    throw new HttpError(401, "Invalid sync node identifier");
  }
  const schemaVersion = Number(versionRaw);
  if (!Number.isInteger(schemaVersion) || schemaVersion !== SYNC_SCHEMA_VERSION) {
    throw new HttpError(400, "Unsupported sync schema version");
  }
  const ts = Number(tsRaw);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > MAX_SYNC_SKEW_SECONDS) {
    throw new HttpError(401, "Sync timestamp outside 300-second replay window");
  }

  const canonical = buildSyncCanonicalString(method, path, tsRaw, rawBody, nodeId, versionRaw);
  const expected = createHmac("sha256", secret).update(canonical).digest("hex");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new HttpError(401, "Invalid sync HMAC signature");
  }

  return { nodeId, schemaVersion };
}
