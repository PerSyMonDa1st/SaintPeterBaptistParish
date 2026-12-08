import { NextRequest } from "next/server";
import { and, desc, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { staffUsers } from "@/db/schema/auth";
import { documentAttachments } from "@/db/schema/documents-notifications";
import { syncCheckpoints, syncConflicts, syncOutbox } from "@/db/schema/sync";
import { hasCapability, requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { jsonError, jsonOk } from "@/lib/http";

export async function GET(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "sync:read");
    const db = getDb();
    const env = getEnv();

    const checkpoints =
      env.NODE_ORIGIN === "local"
        ? await db.select().from(syncCheckpoints).where(eq(syncCheckpoints.peerId, "cloud-primary")).limit(1)
        : [];
    const fallbackCheckpoints =
      checkpoints.length === 0
        ? await db
            .select()
            .from(syncCheckpoints)
            .orderBy(sql`${syncCheckpoints.lastSyncedAt} DESC NULLS LAST`)
            .limit(1)
        : checkpoints;
    const checkpoint = fallbackCheckpoints[0] ?? null;
    const lastPushedSeqId = checkpoint?.lastPushedSeqId ?? 0;

    const [
      [{ count: pendingOutboxCount }],
      [{ count: pendingBlobCount }],
      [{ count: unresolvedConflictCount }],
      unresolvedConflicts,
      recentResolvedConflicts,
    ] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(syncOutbox)
        .where(and(eq(syncOutbox.originNode, env.NODE_ORIGIN), gt(syncOutbox.seqId, lastPushedSeqId))),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(documentAttachments)
        .where(
          env.NODE_ORIGIN === "local"
            ? isNull(documentAttachments.cloudSyncedAt)
            : isNull(documentAttachments.localSyncedAt)
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(syncConflicts)
        .where(isNull(syncConflicts.resolvedAt)),
      db
        .select()
        .from(syncConflicts)
        .where(isNull(syncConflicts.resolvedAt))
        .orderBy(desc(syncConflicts.createdAt))
        .limit(50),
      db
        .select({
          id: syncConflicts.id,
          entityType: syncConflicts.entityType,
          entityId: syncConflicts.entityId,
          resolutionRule: syncConflicts.resolutionRule,
          resolvedBy: syncConflicts.resolvedBy,
          resolvedByName: staffUsers.fullName,
          resolvedAt: syncConflicts.resolvedAt,
          createdAt: syncConflicts.createdAt,
        })
        .from(syncConflicts)
        .leftJoin(staffUsers, eq(syncConflicts.resolvedBy, staffUsers.id))
        .where(isNotNull(syncConflicts.resolvedAt))
        .orderBy(desc(syncConflicts.resolvedAt))
        .limit(15),
    ]);

    return jsonOk({
      nodeOrigin: env.NODE_ORIGIN,
      nodeId: env.NODE_ID,
      checkpoint,
      pendingOutboxCount,
      pendingBlobCount,
      unresolvedConflictCount,
      unresolvedConflicts,
      recentResolvedConflicts,
      canTrigger: hasCapability(user.role, "sync:trigger"),
      canResolve: hasCapability(user.role, "sync:resolve"),
    });
  } catch (err) {
    return jsonError(err);
  }
}
