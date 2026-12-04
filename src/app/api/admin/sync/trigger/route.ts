import { NextRequest } from "next/server";
import { getDb } from "@/db";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { runLocalToCloudHttpSync } from "@/lib/sync/engine";

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "sync:trigger");
    const env = getEnv();
    if (env.NODE_ORIGIN !== "local") {
      throw new HttpError(400, "Manual sync trigger must be invoked on the local parish office node");
    }
    const db = getDb();
    let summary;
    try {
      summary = await runLocalToCloudHttpSync(db);
    } catch (syncErr) {
      if (syncErr instanceof HttpError) throw syncErr;
      throw new HttpError(
        502,
        syncErr instanceof Error ? syncErr.message : "Synchronization with cloud peer failed"
      );
    }
    await writeAuditLog(db, {
      actorId: user.id,
      actorRole: user.role,
      action: "MANUAL_SYNC_TRIGGERED",
      entityType: "sync_checkpoints",
      entityId: user.id,
      afterState: summary as unknown as Record<string, unknown>,
      originNode: env.NODE_ORIGIN,
    });
    return jsonOk({ ok: true, summary });
  } catch (err) {
    return jsonError(err);
  }
}
