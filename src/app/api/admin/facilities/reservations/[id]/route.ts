import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { facilities } from "@/db/schema/base-lookup";
import { toTstzRange } from "@/db/schema/common";
import { facilityReservations } from "@/db/schema/facilities-registry";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { extractPgCode, HttpError, jsonError, jsonOk } from "@/lib/http";
import { enqueueNotification } from "@/lib/notifications/enqueue";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidUuid } from "@/lib/time-slots";
import "@/lib/facilities/sync-applier";

const patchResSchema = z.object({
  status: z.enum(["APPROVED", "COMPLETED", "DECLINED", "CANCELLED"]),
  startIso: z.string().datetime().optional(),
  endIso: z.string().datetime().optional(),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "facilities:read");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid facility reservation ID");
    }

    const rows = await getDb()
      .select()
      .from(facilityReservations)
      .where(eq(facilityReservations.id, id))
      .limit(1);
    const existing = rows[0];
    if (!existing) throw new HttpError(404, "Facility reservation not found");

    if (
      user.role === "MINISTRY_LEAD" &&
      (!user.ministryId || existing.ministryId !== user.ministryId)
    ) {
      throw new HttpError(403, "Forbidden for reservations outside your ministry");
    }

    return jsonOk({ reservation: existing });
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
      throw new HttpError(400, "Invalid facility reservation ID");
    }
    const body = patchResSchema.parse(await req.json());
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    if (body.startIso || body.endIso) {
      if (!body.startIso || !body.endIso) {
        throw new HttpError(400, "Both startIso and endIso are required when updating slot times");
      }
      if (new Date(body.endIso) <= new Date(body.startIso)) {
        throw new HttpError(400, "Reservation end time must be strictly after start time");
      }
    }

    const updated = await getDb().transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(facilityReservations)
        .where(eq(facilityReservations.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Facility reservation not found");

      if (existing.status === "COMPLETED") {
        throw new HttpError(409, "Completed facility reservations are final and cannot be modified");
      }
      if (body.status === "COMPLETED" && existing.status !== "APPROVED") {
        throw new HttpError(409, "Only approved facility reservations can be marked completed");
      }

      let confirmedSlot = existing.confirmedSlot;
      if (body.status === "APPROVED") {
        const activeFacility = await tx
          .select({ id: facilities.id })
          .from(facilities)
          .where(and(eq(facilities.id, existing.facilityId), eq(facilities.isActive, true)))
          .limit(1);
        if (!activeFacility[0]) {
          throw new HttpError(409, "Cannot approve reservation for an inactive facility");
        }
        confirmedSlot =
          body.startIso && body.endIso
            ? toTstzRange(body.startIso, body.endIso)
            : (existing.confirmedSlot ?? existing.requestedSlot);
      } else if (body.status === "DECLINED" || body.status === "CANCELLED") {
        confirmedSlot = null;
      }

      const nextVersion = existing.version + 1;
      const rows = await tx
        .update(facilityReservations)
        .set({
          status: body.status,
          confirmedSlot,
          reviewedBy: user.id,
          version: nextVersion,
          updatedAt: now,
        })
        .where(eq(facilityReservations.id, id))
        .returning();

      await emitOutboxEvent(tx, {
        entityType: "facility_reservations",
        entityId: id,
        operation: "STATE_TRANSITION",
        originNode,
        payload: {
          ...rows[0],
          updatedAt: now.toISOString(),
          createdAt: rows[0].createdAt.toISOString(),
        },
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: `FACILITY_RESERVATION_${body.status}`,
        entityType: "facility_reservations",
        entityId: id,
        beforeState: { status: existing.status, confirmedSlot: existing.confirmedSlot },
        afterState: { status: body.status, confirmedSlot },
        originNode,
      });

      await enqueueNotification(tx, {
        recipient: existing.requesterEmail,
        templateName: "BOOKING_STATUS_UPDATED",
        entityId: id,
        eventVersion: `${body.status}_v${nextVersion}`,
        templateVars: {
          title: "Facility Reservation",
          trackingCode: existing.trackingCode,
          status: body.status,
        },
        originNode,
      });

      return rows[0];
    });

    return jsonOk({ reservation: updated });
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
      throw new HttpError(400, "Invalid facility reservation ID");
    }
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    await getDb().transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(facilityReservations)
        .where(eq(facilityReservations.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Facility reservation not found");

      if (existing.status === "COMPLETED") {
        throw new HttpError(409, "Completed facility reservations cannot be deleted");
      }
      if (existing.officialReceiptId !== null) {
        throw new HttpError(409, "Cannot delete a facility reservation linked to an Official Receipt");
      }

      try {
        await tx.delete(facilityReservations).where(eq(facilityReservations.id, id));
      } catch (err) {
        if (extractPgCode(err) === "23503") {
          throw new HttpError(
            409,
            "Cannot delete a facility reservation referenced by other financial or parish records."
          );
        }
        throw err;
      }

      await emitOutboxEvent(tx, {
        entityType: "facility_reservations",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: {
          id,
          _deleted: true,
          updatedAt: now.toISOString(),
        },
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "FACILITY_RESERVATION_DELETED",
        entityType: "facility_reservations",
        entityId: id,
        beforeState: {
          trackingCode: existing.trackingCode,
          status: existing.status,
          requesterName: existing.requesterName,
        },
        originNode,
      });
    });

    return jsonOk({ deleted: true, id });
  } catch (err) {
    return jsonError(err);
  }
}
