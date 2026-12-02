import { NextRequest } from "next/server";
import { getDb } from "@/db";
import { syncCheckpoints } from "@/db/schema/sync";
import { requireStaffUser } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { jsonError, jsonOk } from "@/lib/http";

export async function GET(req: NextRequest) {
  try {
    const user = await requireStaffUser(req);
    const env = getEnv();
    const checkpoints = await getDb().select().from(syncCheckpoints).limit(1);
    return jsonOk({
      user,
      nodeOrigin: env.NODE_ORIGIN,
      nodeId: env.NODE_ID,
      sync: checkpoints[0] ?? null,
    });
  } catch (err) {
    return jsonError(err);
  }
}
