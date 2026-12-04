import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { staffUsers } from "@/db/schema/auth";
import { ministries } from "@/db/schema/base-lookup";
import {
  facilityReservations,
  ministryMemberships,
  parishEvents,
} from "@/db/schema/facilities-registry";
import { writeAuditLog } from "@/lib/audit";
import { hasCapability, requireStaffCapability, requireStaffUser } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { extractPgCode, HttpError, jsonError, jsonOk } from "@/lib/http";
import { safeRevalidatePaths } from "@/lib/revalidate";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidUuid } from "@/lib/time-slots";
import "@/lib/facilities/sync-applier";

const patchMinistrySchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    category: z.enum(["LITURGICAL", "SOCIAL_ACTION", "YOUTH", "FORMATION", "FINANCE_ADMIN"]).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    isActive: z.boolean().optional(),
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
      throw new HttpError(400, "Invalid ministry ID");
    }

    const canRead =
      hasCapability(user.role, "registry:read") ||
      (hasCapability(user.role, "registry:own_ministry") && user.ministryId === id);
    if (!canRead) throw new HttpError(403, "Forbidden for this ministry");

    const rows = await getDb().select().from(ministries).where(eq(ministries.id, id)).limit(1);
    if (!rows[0]) throw new HttpError(404, "Ministry not found");
    return jsonOk({ ministry: rows[0] });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "registry:manage");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid ministry ID");
    }
    const body = patchMinistrySchema.parse(await req.json());
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    const updated = await getDb().transaction(async (tx) => {
      const existingRows = await tx.select().from(ministries).where(eq(ministries.id, id)).limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Ministry not found");

      const nextIsActive = body.isActive !== undefined ? body.isActive : existing.isActive;
      const rows = await tx
        .update(ministries)
        .set({
          name: body.name ?? existing.name,
          category: body.category ?? existing.category,
          description:
            body.description !== undefined
              ? body.description?.trim()
                ? body.description.trim()
                : null
              : existing.description,
          isActive: nextIsActive,
          updatedAt: now,
        })
        .where(eq(ministries.id, id))
        .returning();

      await emitOutboxEvent(tx, {
        entityType: "ministries",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: { ...rows[0], updatedAt: now.toISOString() },
      });

      const action =
        body.isActive !== undefined && body.isActive !== existing.isActive
          ? nextIsActive
            ? "MINISTRY_ACTIVATED"
            : "MINISTRY_DEACTIVATED"
          : "MINISTRY_UPDATED";

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action,
        entityType: "ministries",
        entityId: id,
        beforeState: {
          name: existing.name,
          category: existing.category,
          isActive: existing.isActive,
        },
        afterState: {
          name: rows[0].name,
          category: rows[0].category,
          isActive: rows[0].isActive,
        },
        originNode,
      });

      return rows[0];
    });

    safeRevalidatePaths(["/", "/ministries"]);
    return jsonOk({ ministry: updated });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "registry:manage");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid ministry ID");
    }
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    await getDb().transaction(async (tx) => {
      const existingRows = await tx.select().from(ministries).where(eq(ministries.id, id)).limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Ministry not found");

      const [staffRef, memRef, eventRef, resRef] = await Promise.all([
        tx.select({ id: staffUsers.id }).from(staffUsers).where(eq(staffUsers.ministryId, id)).limit(1),
        tx
          .select({ id: ministryMemberships.id })
          .from(ministryMemberships)
          .where(eq(ministryMemberships.ministryId, id))
          .limit(1),
        tx.select({ id: parishEvents.id }).from(parishEvents).where(eq(parishEvents.ministryId, id)).limit(1),
        tx
          .select({ id: facilityReservations.id })
          .from(facilityReservations)
          .where(eq(facilityReservations.ministryId, id))
          .limit(1),
      ]);

      if (staffRef[0] || memRef[0] || eventRef[0] || resRef[0]) {
        throw new HttpError(
          409,
          "Cannot delete ministry because it is referenced by staff accounts, memberships, events, or reservations. Disable the ministry instead."
        );
      }

      try {
        await tx.delete(ministries).where(eq(ministries.id, id));
      } catch (err) {
        if (extractPgCode(err) === "23503") {
          throw new HttpError(
            409,
            "Cannot delete ministry because it is referenced by staff accounts, memberships, events, or reservations. Disable the ministry instead."
          );
        }
        throw err;
      }

      await emitOutboxEvent(tx, {
        entityType: "ministries",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: { id, _deleted: true, updatedAt: now.toISOString() },
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "MINISTRY_DELETED",
        entityType: "ministries",
        entityId: id,
        beforeState: { name: existing.name, category: existing.category },
        originNode,
      });
    });

    safeRevalidatePaths(["/", "/ministries"]);
    return jsonOk({ deleted: true, id });
  } catch (err) {
    return jsonError(err);
  }
}
