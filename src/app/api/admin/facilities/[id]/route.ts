import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { facilities } from "@/db/schema/base-lookup";
import { facilityReservations, parishEvents } from "@/db/schema/facilities-registry";
import { sacramentalRequests } from "@/db/schema/sacraments";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { MAX_CENTAVOS } from "@/lib/finance/centavos";
import { extractPgCode, HttpError, jsonError, jsonOk } from "@/lib/http";
import { safeRevalidatePaths } from "@/lib/revalidate";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidUuid } from "@/lib/time-slots";

const patchFacilitySchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    capacity: z.number().int().positive().max(100000).nullable().optional(),
    suggestedFeeCentavos: z.number().int().nonnegative().max(MAX_CENTAVOS).optional(),
    isPublicBookable: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field must be provided" });

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireStaffCapability(req, "facilities:read");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid facility ID");
    }

    const rows = await getDb().select().from(facilities).where(eq(facilities.id, id)).limit(1);
    if (!rows[0]) throw new HttpError(404, "Facility not found");
    return jsonOk({ facility: rows[0] });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "facilities:manage");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid facility ID");
    }
    const body = patchFacilitySchema.parse(await req.json());
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    const updated = await getDb().transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(facilities)
        .where(eq(facilities.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Facility not found");

      const nextIsActive = body.isActive !== undefined ? body.isActive : existing.isActive;
      const rows = await tx
        .update(facilities)
        .set({
          name: body.name ?? existing.name,
          capacity: body.capacity !== undefined ? body.capacity : existing.capacity,
          suggestedFeeCentavos:
            body.suggestedFeeCentavos !== undefined
              ? body.suggestedFeeCentavos
              : existing.suggestedFeeCentavos,
          isPublicBookable:
            body.isPublicBookable !== undefined ? body.isPublicBookable : existing.isPublicBookable,
          isActive: nextIsActive,
          updatedAt: now,
        })
        .where(eq(facilities.id, id))
        .returning();

      await emitOutboxEvent(tx, {
        entityType: "facilities",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: { ...rows[0], updatedAt: now.toISOString() },
      });

      const action =
        body.isActive !== undefined && body.isActive !== existing.isActive
          ? nextIsActive
            ? "FACILITY_ACTIVATED"
            : "FACILITY_DEACTIVATED"
          : "FACILITY_UPDATED";

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action,
        entityType: "facilities",
        entityId: id,
        beforeState: {
          name: existing.name,
          capacity: existing.capacity,
          suggestedFeeCentavos: existing.suggestedFeeCentavos,
          isPublicBookable: existing.isPublicBookable,
          isActive: existing.isActive,
        },
        afterState: {
          name: rows[0].name,
          capacity: rows[0].capacity,
          suggestedFeeCentavos: rows[0].suggestedFeeCentavos,
          isPublicBookable: rows[0].isPublicBookable,
          isActive: rows[0].isActive,
        },
        originNode,
      });

      return rows[0];
    });

    safeRevalidatePaths(["/", "/facilities"]);
    return jsonOk({ facility: updated });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "facilities:manage");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid facility ID");
    }
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    await getDb().transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(facilities)
        .where(eq(facilities.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Facility not found");

      const [resRef, eventRef, sacRef] = await Promise.all([
        tx
          .select({ id: facilityReservations.id })
          .from(facilityReservations)
          .where(eq(facilityReservations.facilityId, id))
          .limit(1),
        tx
          .select({ id: parishEvents.id })
          .from(parishEvents)
          .where(eq(parishEvents.facilityId, id))
          .limit(1),
        tx
          .select({ id: sacramentalRequests.id })
          .from(sacramentalRequests)
          .where(eq(sacramentalRequests.venueId, id))
          .limit(1),
      ]);

      if (resRef[0] || eventRef[0] || sacRef[0]) {
        throw new HttpError(
          409,
          "Cannot delete facility because it is referenced by reservations, events, or sacramental requests. Disable the facility instead."
        );
      }

      try {
        await tx.delete(facilities).where(eq(facilities.id, id));
      } catch (err) {
        if (extractPgCode(err) === "23503") {
          throw new HttpError(
            409,
            "Cannot delete facility because it is referenced by reservations, events, or sacramental requests. Disable the facility instead."
          );
        }
        throw err;
      }

      await emitOutboxEvent(tx, {
        entityType: "facilities",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: { id, _deleted: true, updatedAt: now.toISOString() },
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "FACILITY_DELETED",
        entityType: "facilities",
        entityId: id,
        beforeState: {
          name: existing.name,
          capacity: existing.capacity,
          suggestedFeeCentavos: existing.suggestedFeeCentavos,
          isActive: existing.isActive,
        },
        originNode,
      });
    });

    safeRevalidatePaths(["/", "/facilities"]);
    return jsonOk({ deleted: true, id });
  } catch (err) {
    return jsonError(err);
  }
}
