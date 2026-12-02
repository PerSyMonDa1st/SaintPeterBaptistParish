import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { syncConflicts } from "@/db/schema/sync";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { isValidUuid } from "@/lib/time-slots";

const resolveSchema = z.object({
  resolutionNotes: z.string().trim().max(500).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "sync:resolve");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid conflict ID.");
    }

    const rawBody = await req.json().catch(() => ({}));
    const body = resolveSchema.parse(rawBody ?? {});
    const resolutionNotes = body.resolutionNotes?.trim() || null;
    const now = new Date();

    const updated = await getDb().transaction(async (tx) => {
      const existing = await tx.select().from(syncConflicts).where(eq(syncConflicts.id, id)).limit(1);
      if (!existing[0]) throw new HttpError(404, "Conflict not found");
      if (existing[0].resolvedAt) {
        throw new HttpError(409, "Conflict has already been marked reviewed.");
      }

      const rows = await tx
        .update(syncConflicts)
        .set({ resolvedBy: user.id, resolvedAt: now })
        .where(eq(syncConflicts.id, id))
        .returning();

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "SYNC_CONFLICT_RESOLVED",
        entityType: "sync_conflicts",
        entityId: id,
        beforeState: { resolvedAt: null, resolutionRule: existing[0].resolutionRule },
        afterState: { resolvedAt: now.toISOString(), resolutionRule: existing[0].resolutionRule },
        reason: resolutionNotes,
        originNode: getEnv().NODE_ORIGIN,
      });

      return rows[0];
    });

    return jsonOk({ conflict: updated });
  } catch (err) {
    return jsonError(err);
  }
}
