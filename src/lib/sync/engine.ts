import { asc, eq, gt, isNull } from "drizzle-orm";
import type { AppDb } from "@/db";
import { documentAttachments } from "@/db/schema/documents-notifications";
import { syncCheckpoints, syncOutbox } from "@/db/schema/sync";
import { getEnv } from "@/lib/env";
import { getObjectBytes, putObjectBytes } from "@/lib/storage/s3";
import { sha256Hex } from "@/lib/storage/crypto";
import { applyRemoteSyncEvent, type SyncEventEnvelope } from "./applier";
import { signSyncRequest } from "./hmac";
import "@/lib/sacraments/service";
import "@/lib/masses/sync-applier";
import "@/lib/facilities/sync-applier";

const PEER_ID = "cloud-primary";

export interface SyncCycleSummary {
  pushedEvents: number;
  pulledEvents: number;
  uploadedBlobs: number;
  downloadedBlobs: number;
  conflictsDetected: number;
}

export async function runDualDbSyncCycle(
  localDb: AppDb,
  cloudDb: AppDb,
  batchSize = 100
): Promise<{ pushed: number; pulled: number; conflicts: number }> {
  let checkpoint = (
    await localDb.select().from(syncCheckpoints).where(eq(syncCheckpoints.peerId, PEER_ID)).limit(1)
  )[0];
  if (!checkpoint) {
    await localDb.insert(syncCheckpoints).values({ peerId: PEER_ID }).onConflictDoNothing();
    checkpoint = {
      peerId: PEER_ID,
      lastPushedSeqId: 0,
      lastPulledSeqId: 0,
      lastSyncedAt: null,
      lastError: null,
    };
  }

  let pushed = 0;
  let pulled = 0;
  let conflicts = 0;

  // 1. Push local -> cloud
  while (true) {
    const batch = await localDb
      .select()
      .from(syncOutbox)
      .where(gt(syncOutbox.seqId, checkpoint.lastPushedSeqId))
      .orderBy(asc(syncOutbox.seqId))
      .limit(batchSize);
    if (batch.length === 0) break;

    await cloudDb.transaction(async (tx) => {
      for (const ev of batch) {
        const res = await applyRemoteSyncEvent(tx, {
          seqId: ev.seqId,
          eventId: ev.eventId,
          originNode: ev.originNode,
          entityType: ev.entityType,
          entityId: ev.entityId,
          operation: ev.operation as SyncEventEnvelope["operation"],
          schemaVersion: ev.schemaVersion,
          payload: ev.payload as Record<string, unknown>,
          createdAt: ev.createdAt.toISOString(),
        });
        if (res.status === "APPLIED") pushed++;
        if (res.conflict) conflicts++;
      }
    });

    const ackedSeq = batch[batch.length - 1].seqId;
    await localDb
      .update(syncCheckpoints)
      .set({ lastPushedSeqId: ackedSeq, lastSyncedAt: new Date(), lastError: null })
      .where(eq(syncCheckpoints.peerId, PEER_ID));
    checkpoint.lastPushedSeqId = ackedSeq;
  }

  // 2. Pull cloud -> local
  while (true) {
    const batch = await cloudDb
      .select()
      .from(syncOutbox)
      .where(gt(syncOutbox.seqId, checkpoint.lastPulledSeqId))
      .orderBy(asc(syncOutbox.seqId))
      .limit(batchSize);
    if (batch.length === 0) break;

    await localDb.transaction(async (tx) => {
      for (const ev of batch) {
        const res = await applyRemoteSyncEvent(tx, {
          seqId: ev.seqId,
          eventId: ev.eventId,
          originNode: ev.originNode,
          entityType: ev.entityType,
          entityId: ev.entityId,
          operation: ev.operation as SyncEventEnvelope["operation"],
          schemaVersion: ev.schemaVersion,
          payload: ev.payload as Record<string, unknown>,
          createdAt: ev.createdAt.toISOString(),
        });
        if (res.status === "APPLIED") pulled++;
        if (res.conflict) conflicts++;
      }
    });

    const pulledSeq = batch[batch.length - 1].seqId;
    await localDb
      .update(syncCheckpoints)
      .set({ lastPulledSeqId: pulledSeq, lastSyncedAt: new Date(), lastError: null })
      .where(eq(syncCheckpoints.peerId, PEER_ID));
    checkpoint.lastPulledSeqId = pulledSeq;
  }

  return { pushed, pulled, conflicts };
}

/** Runs one full HTTP sync cycle from the Local Parish Office node to Cloud Node. */
export async function runLocalToCloudHttpSync(db: AppDb): Promise<SyncCycleSummary> {
  const env = getEnv();
  const baseUrl = env.CLOUD_SYNC_BASE_URL;
  if (!baseUrl) {
    throw new Error("CLOUD_SYNC_BASE_URL is not configured");
  }

  let checkpoint = (
    await db.select().from(syncCheckpoints).where(eq(syncCheckpoints.peerId, PEER_ID)).limit(1)
  )[0];
  if (!checkpoint) {
    await db.insert(syncCheckpoints).values({ peerId: PEER_ID }).onConflictDoNothing();
    checkpoint = {
      peerId: PEER_ID,
      lastPushedSeqId: 0,
      lastPulledSeqId: 0,
      lastSyncedAt: null,
      lastError: null,
    };
  }

  let pushedEvents = 0;
  let pulledEvents = 0;
  let uploadedBlobs = 0;
  let downloadedBlobs = 0;
  let conflictsDetected = 0;

  try {
    // 1. Push outbox batches
    while (true) {
      const batch = await db
        .select()
        .from(syncOutbox)
        .where(gt(syncOutbox.seqId, checkpoint.lastPushedSeqId))
        .orderBy(asc(syncOutbox.seqId))
        .limit(100);
      if (batch.length === 0) break;

      const bodyStr = JSON.stringify({
        nodeId: env.NODE_ID,
        events: batch.map((ev) => ({
          seqId: ev.seqId,
          eventId: ev.eventId,
          originNode: ev.originNode,
          entityType: ev.entityType,
          entityId: ev.entityId,
          operation: ev.operation,
          schemaVersion: ev.schemaVersion,
          payload: ev.payload,
          createdAt: ev.createdAt.toISOString(),
        })),
      });

      const headers = signSyncRequest("POST", "/api/sync/push", bodyStr);
      const res = await fetch(`${baseUrl}/api/sync/push`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: bodyStr,
      });
      if (!res.ok) throw new Error(`Sync push failed (${res.status}): ${await res.text()}`);
      const json = (await res.json()) as {
        ackedSeqId: number;
        appliedCount: number;
        conflicts: unknown[];
      };

      pushedEvents += json.appliedCount;
      conflictsDetected += json.conflicts.length;
      checkpoint.lastPushedSeqId = json.ackedSeqId;
      await db
        .update(syncCheckpoints)
        .set({ lastPushedSeqId: json.ackedSeqId, lastSyncedAt: new Date(), lastError: null })
        .where(eq(syncCheckpoints.peerId, PEER_ID));
    }

    // 2. Pull outbox batches
    while (true) {
      const pathAndQuery = `/api/sync/pull?afterSeqId=${checkpoint.lastPulledSeqId}&limit=100`;
      const headers = signSyncRequest("GET", pathAndQuery, "");
      const res = await fetch(`${baseUrl}${pathAndQuery}`, { headers });
      if (!res.ok) throw new Error(`Sync pull failed (${res.status}): ${await res.text()}`);

      const json = (await res.json()) as {
        events: SyncEventEnvelope[];
        latestSeqId: number;
        hasMore: boolean;
      };
      if (json.events.length === 0) break;

      await db.transaction(async (tx) => {
        for (const ev of json.events) {
          const r = await applyRemoteSyncEvent(tx, ev);
          if (r.status === "APPLIED") pulledEvents++;
          if (r.conflict) conflictsDetected++;
        }
      });

      checkpoint.lastPulledSeqId = json.latestSeqId;
      await db
        .update(syncCheckpoints)
        .set({ lastPulledSeqId: json.latestSeqId, lastSyncedAt: new Date(), lastError: null })
        .where(eq(syncCheckpoints.peerId, PEER_ID));

      if (!json.hasMore) break;
    }

    // 3. Upload local blobs missing on cloud
    const pendingUploads = await db
      .select()
      .from(documentAttachments)
      .where(isNull(documentAttachments.cloudSyncedAt))
      .limit(25);

    for (const att of pendingUploads) {
      if (!att.localSyncedAt) continue;
      const bytes = await getObjectBytes(att.storageKey);
      const digest = sha256Hex(bytes);
      if (digest !== att.sha256Hex) continue;

      const presignBody = JSON.stringify({ attachmentId: att.id, direction: "UPLOAD" });
      const pRes = await fetch(`${baseUrl}/api/sync/blobs/presign`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...signSyncRequest("POST", "/api/sync/blobs/presign", presignBody),
        },
        body: presignBody,
      });
      if (!pRes.ok) continue;
      const { presignedUrl } = (await pRes.json()) as { presignedUrl: string };

      const putRes = await fetch(presignedUrl, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: new Uint8Array(bytes),
      });
      if (!putRes.ok) continue;

      const ackBody = JSON.stringify({
        attachmentId: att.id,
        side: "cloud",
        sha256Hex: digest,
      });
      const ackRes = await fetch(`${baseUrl}/api/sync/blobs/ack`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...signSyncRequest("POST", "/api/sync/blobs/ack", ackBody),
        },
        body: ackBody,
      });
      if (ackRes.ok) {
        await db
          .update(documentAttachments)
          .set({ cloudSyncedAt: new Date() })
          .where(eq(documentAttachments.id, att.id));
        uploadedBlobs++;
      }
    }

    // 4. Download cloud blobs missing locally
    const pendingDownloads = await db
      .select()
      .from(documentAttachments)
      .where(isNull(documentAttachments.localSyncedAt))
      .limit(25);

    for (const att of pendingDownloads) {
      if (!att.cloudSyncedAt) continue;
      const presignBody = JSON.stringify({ attachmentId: att.id, direction: "DOWNLOAD" });
      const pRes = await fetch(`${baseUrl}/api/sync/blobs/presign`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...signSyncRequest("POST", "/api/sync/blobs/presign", presignBody),
        },
        body: presignBody,
      });
      if (!pRes.ok) continue;
      const { presignedUrl, expectedSha256Hex } = (await pRes.json()) as {
        presignedUrl: string;
        expectedSha256Hex: string;
      };

      const dlRes = await fetch(presignedUrl);
      if (!dlRes.ok) continue;
      const buf = Buffer.from(await dlRes.arrayBuffer());
      if (sha256Hex(buf) !== expectedSha256Hex) continue;

      await putObjectBytes(att.storageKey, buf);

      const ackBody = JSON.stringify({
        attachmentId: att.id,
        side: "local",
        sha256Hex: expectedSha256Hex,
      });
      const ackRes = await fetch(`${baseUrl}/api/sync/blobs/ack`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...signSyncRequest("POST", "/api/sync/blobs/ack", ackBody),
        },
        body: ackBody,
      });

      if (ackRes.ok) {
        await db
          .update(documentAttachments)
          .set({ localSyncedAt: new Date() })
          .where(eq(documentAttachments.id, att.id));
        downloadedBlobs++;
      }
    }

    return { pushedEvents, pulledEvents, uploadedBlobs, downloadedBlobs, conflictsDetected };
  } catch (err) {
    await db
      .update(syncCheckpoints)
      .set({ lastError: err instanceof Error ? err.message : String(err) })
      .where(eq(syncCheckpoints.peerId, PEER_ID));
    throw err;
  }
}
