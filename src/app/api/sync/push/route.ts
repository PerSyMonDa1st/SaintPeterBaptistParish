import { NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { jsonError, jsonOk } from "@/lib/http";
import { applyRemoteSyncEvent, type SyncEventEnvelope } from "@/lib/sync/applier";
import { verifySyncRequestHeaders } from "@/lib/sync/hmac";
import "@/lib/sacraments/service";
import "@/lib/masses/sync-applier";
import "@/lib/facilities/sync-applier";

const pushSchema = z.object({
  nodeId: z.string().min(1),
  events: z
    .array(
      z.object({
        seqId: z.number().int().positive(),
        eventId: z.string().uuid(),
        originNode: z.enum(["local", "cloud"]),
        entityType: z.string().min(1).max(64),
        entityId: z.string().uuid(),
        operation: z.enum(["UPSERT", "APPEND", "STATE_TRANSITION"]),
        schemaVersion: z.number().int().positive().default(1),
        payload: z.record(z.unknown()),
        createdAt: z.string(),
      })
    )
    .max(200),
});

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    verifySyncRequestHeaders(req.headers, "POST", req.nextUrl.pathname, rawBody);
    const body = pushSchema.parse(JSON.parse(rawBody));

    let appliedCount = 0;
    let duplicateCount = 0;
    const conflicts: Array<{ entityType: string; entityId: string }> = [];
    let ackedSeqId = 0;

    await getDb().transaction(async (tx) => {
      for (const ev of body.events) {
        const res = await applyRemoteSyncEvent(tx, ev as SyncEventEnvelope);
        if (res.status === "APPLIED") appliedCount++;
        else duplicateCount++;
        if (res.conflict) {
          conflicts.push({ entityType: ev.entityType, entityId: ev.entityId });
        }
        ackedSeqId = ev.seqId;
      }
    });

    return jsonOk({ ackedSeqId, appliedCount, duplicateCount, conflicts });
  } catch (err) {
    return jsonError(err);
  }
}
