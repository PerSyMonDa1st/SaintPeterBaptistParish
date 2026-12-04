import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { ministryMemberships } from "@/db/schema/facilities-registry";
import { writeAuditLog } from "@/lib/audit";
import { hasCapability, requireStaffUser } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { safeRevalidatePaths } from "@/lib/revalidate";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidCalendarDate, isValidUuid } from "@/lib/time-slots";
import "@/lib/facilities/sync-applier";

const patchMembershipSchema = z
  .object({
    roleTitle: z.string().trim().max(80).nullable().optional(),
    joinedDate: z
      .union([
        z.string().refine(isValidCalendarDate, "Invalid calendar date (YYYY-MM-DD)"),
        z.literal(""),
        z.null(),
      ])
      .optional(),
    status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field must be provided" });

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffUser(req);
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid membership ID");
    }

    const rows = await getDb()
      .select()
      .from(ministryMemberships)
      .where(eq(ministryMemberships.id, id))
      .limit(1);
    const existing = rows[0];
    if (!existing) throw new HttpError(404, "Ministry membership not found");

    const allowed =
      hasCapability(user.role, "registry:read") ||
      (hasCapability(user.role, "registry:own_ministry") && user.ministryId === existing.ministryId);
    if (!allowed) throw new HttpError(403, "Forbidden for this ministry membership");

    return jsonOk({ membership: existing });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffUser(req);
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid membership ID");
    }
    const body = patchMembershipSchema.parse(await req.json());
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    const updated = await getDb().transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(ministryMemberships)
        .where(eq(ministryMemberships.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Ministry membership not found");

      const allowed =
        hasCapability(user.role, "registry:manage") ||
        (hasCapability(user.role, "registry:own_ministry") && user.ministryId === existing.ministryId);
      if (!allowed) throw new HttpError(403, "Not permitted to update this ministry membership");

      const rows = await tx
        .update(ministryMemberships)
        .set({
          roleTitle:
            body.roleTitle !== undefined
              ? body.roleTitle?.trim()
                ? body.roleTitle.trim()
                : null
              : existing.roleTitle,
          joinedDate:
            body.joinedDate !== undefined
              ? body.joinedDate?.trim()
                ? body.joinedDate.trim()
                : null
              : existing.joinedDate,
          status: body.status ?? existing.status,
          updatedAt: now,
        })
        .where(eq(ministryMemberships.id, id))
        .returning();

      await emitOutboxEvent(tx, {
        entityType: "ministry_memberships",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: { ...rows[0], updatedAt: now.toISOString() },
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "MINISTRY_MEMBER_UPDATED",
        entityType: "ministry_memberships",
        entityId: id,
        beforeState: { roleTitle: existing.roleTitle, status: existing.status },
        afterState: { roleTitle: rows[0].roleTitle, status: rows[0].status },
        originNode,
      });

      return rows[0];
    });

    safeRevalidatePaths(["/", "/ministries"]);
    return jsonOk({ membership: updated });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffUser(req);
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid membership ID");
    }
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    await getDb().transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(ministryMemberships)
        .where(eq(ministryMemberships.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Ministry membership not found");

      const allowed =
        hasCapability(user.role, "registry:manage") ||
        (hasCapability(user.role, "registry:own_ministry") && user.ministryId === existing.ministryId);
      if (!allowed) throw new HttpError(403, "Not permitted to remove this ministry membership");

      await tx.delete(ministryMemberships).where(eq(ministryMemberships.id, id));

      await emitOutboxEvent(tx, {
        entityType: "ministry_memberships",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: { id, _deleted: true, updatedAt: now.toISOString() },
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "MINISTRY_MEMBER_REMOVED",
        entityType: "ministry_memberships",
        entityId: id,
        beforeState: {
          ministryId: existing.ministryId,
          parishionerId: existing.parishionerId,
          roleTitle: existing.roleTitle,
        },
        originNode,
      });
    });

    safeRevalidatePaths(["/", "/ministries"]);
    return jsonOk({ deleted: true, id });
  } catch (err) {
    return jsonError(err);
  }
}
