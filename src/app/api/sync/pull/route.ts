import { NextRequest } from "next/server";
import { and, asc, eq, gt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { syncCheckpoints, syncOutbox } from "@/db/schema/sync";
import { jsonError, jsonOk } from "@/lib/http";
import { verifySyncRequestHeaders } from "@/lib/sync/hmac";

export async function GET(req: NextRequest) {
  try {
    const pathAndQuery = `${req.nextUrl.pathname}${req.nextUrl.search}`;
    const { nodeId } = verifySyncRequestHeaders(req.headers, "GET", pathAndQuery, "");

    const afterSeqId = Math.max(0, Number(req.nextUrl.searchParams.get("afterSeqId") ?? "0") || 0);
    const limit = Math.min(200, Math.max(1, Number(req.nextUrl.searchParams.get("limit") ?? "100") || 100));

    const db = getDb();
    const rows = await db
      .select()
      .from(syncOutbox)
      .where(and(eq(syncOutbox.originNode, "cloud"), gt(syncOutbox.seqId, afterSeqId)))
      .orderBy(asc(syncOutbox.seqId))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const events = rows.slice(0, limit);
    const latestSeqId = events.length > 0 ? events[events.length - 1].seqId : afterSeqId;
    const now = new Date();

    await db
      .insert(syncCheckpoints)
      .values({
        peerId: nodeId,
        lastPushedSeqId: latestSeqId,
        lastPulledSeqId: 0,
        lastSyncedAt: now,
        lastError: null,
      })
      .onConflictDoUpdate({
        target: syncCheckpoints.peerId,
        set: {
          lastPushedSeqId: sql`GREATEST(${syncCheckpoints.lastPushedSeqId}, ${latestSeqId})`,
          lastSyncedAt: now,
          lastError: null,
        },
      });

    return jsonOk({
      events: events.map((ev) => ({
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
      latestSeqId,
      hasMore,
    });
  } catch (err) {
    return jsonError(err);
  }
}
