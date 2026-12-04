import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { staffUsers } from "@/db/schema/auth";
import { facilities } from "@/db/schema/base-lookup";
import { toTstzRange } from "@/db/schema/common";
import { sacramentalRegisters, sacramentalRequests } from "@/db/schema/sacraments";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { extractPgCode, HttpError, jsonError, jsonOk } from "@/lib/http";
import { enqueueNotification } from "@/lib/notifications/enqueue";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidUuid } from "@/lib/time-slots";
import "@/lib/sacraments/service";

const patchReqSchema = z.object({
  status: z.enum(["MISSING_REQUIREMENTS", "APPROVED", "COMPLETED", "DECLINED", "CANCELLED"]),
  venueId: z.string().uuid().nullable().optional(),
  celebrantId: z.string().uuid().nullable().optional(),
  slotStartIso: z.string().datetime().nullable().optional(),
  slotEndIso: z.string().datetime().nullable().optional(),
  staffNotes: z.string().max(1000).nullable().optional(),
  publicStatusNote: z.string().max(500).nullable().optional(),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireStaffCapability(req, "sacraments:manage");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid sacramental request ID");
    }

    const rows = await getDb()
      .select()
      .from(sacramentalRequests)
      .where(eq(sacramentalRequests.id, id))
      .limit(1);
    if (!rows[0]) throw new HttpError(404, "Sacramental request not found");

    return jsonOk({ request: rows[0] });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "sacraments:manage");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid sacramental request ID");
    }
    const body = patchReqSchema.parse(await req.json());
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();
    const db = getDb();

    if (body.slotStartIso || body.slotEndIso) {
      if (!body.slotStartIso || !body.slotEndIso) {
        throw new HttpError(400, "Both slotStartIso and slotEndIso are required when updating slot times");
      }
      if (new Date(body.slotEndIso) <= new Date(body.slotStartIso)) {
        throw new HttpError(400, "Confirmed slot end time must be strictly after start time");
      }
    }

    if (body.venueId) {
      const fac = await db
        .select({ id: facilities.id })
        .from(facilities)
        .where(and(eq(facilities.id, body.venueId), eq(facilities.isActive, true)))
        .limit(1);
      if (!fac[0]) throw new HttpError(404, "Selected venue facility not found or inactive");
    }
    if (body.celebrantId) {
      const cel = await db
        .select({ id: staffUsers.id })
        .from(staffUsers)
        .where(and(eq(staffUsers.id, body.celebrantId), eq(staffUsers.isActive, true)))
        .limit(1);
      if (!cel[0]) throw new HttpError(404, "Selected celebrant not found or inactive");
    }

    const updated = await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(sacramentalRequests)
        .where(eq(sacramentalRequests.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Sacramental request not found");

      if (existing.status === "COMPLETED") {
        throw new HttpError(409, "Completed sacramental requests are final and cannot be modified");
      }
      if (body.status === "COMPLETED" && existing.status !== "APPROVED") {
        throw new HttpError(409, "Only approved sacramental requests can be marked completed");
      }

      const nextVenueId = body.venueId !== undefined ? body.venueId : existing.venueId;
      const nextCelebrantId = body.celebrantId !== undefined ? body.celebrantId : existing.celebrantId;

      let confirmedSlot = existing.confirmedSlot;
      if (body.status === "APPROVED") {
        if (body.slotStartIso && body.slotEndIso) {
          confirmedSlot = toTstzRange(body.slotStartIso, body.slotEndIso);
        } else if (!confirmedSlot && existing.preferredSlot) {
          confirmedSlot = existing.preferredSlot;
        }
        if (existing.requestKind === "BOOKING") {
          if (!confirmedSlot) {
            throw new HttpError(400, "Confirmed slot start/end time is required to approve a booking");
          }
          if (!nextVenueId && !nextCelebrantId) {
            throw new HttpError(400, "Assign at least a venue or a celebrant before approving a booking");
          }
        }
      } else if (body.status === "DECLINED" || body.status === "CANCELLED") {
        confirmedSlot = null;
      }

      const nextVersion = existing.version + 1;
      const rows = await tx
        .update(sacramentalRequests)
        .set({
          status: body.status,
          venueId: nextVenueId,
          celebrantId: nextCelebrantId,
          confirmedSlot,
          staffNotes: body.staffNotes !== undefined ? body.staffNotes : existing.staffNotes,
          publicStatusNote:
            body.publicStatusNote !== undefined ? body.publicStatusNote : existing.publicStatusNote,
          reviewedBy: user.id,
          reviewedAt: now,
          version: nextVersion,
          updatedAt: now,
        })
        .where(eq(sacramentalRequests.id, id))
        .returning();

      await emitOutboxEvent(tx, {
        entityType: "sacramental_requests",
        entityId: id,
        operation: "STATE_TRANSITION",
        originNode,
        payload: {
          ...rows[0],
          reviewedAt: now.toISOString(),
          updatedAt: now.toISOString(),
          createdAt: rows[0].createdAt.toISOString(),
        },
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: `SACRAMENT_${body.status}`,
        entityType: "sacramental_requests",
        entityId: id,
        beforeState: { status: existing.status, venueId: existing.venueId, celebrantId: existing.celebrantId },
        afterState: {
          status: body.status,
          venueId: rows[0].venueId,
          celebrantId: rows[0].celebrantId,
          confirmedSlot,
        },
        reason: body.publicStatusNote ?? body.staffNotes ?? null,
        originNode,
      });

      await enqueueNotification(tx, {
        recipient: existing.applicantEmail,
        templateName: "BOOKING_STATUS_UPDATED",
        entityId: id,
        eventVersion: `${body.status}_v${nextVersion}`,
        templateVars: {
          title: `${existing.sacramentType} Request`,
          trackingCode: existing.trackingCode,
          status: body.status,
          note: body.publicStatusNote ?? "",
        },
        originNode,
      });

      return rows[0];
    });

    return jsonOk({ request: updated });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "sacraments:manage");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid sacramental request ID");
    }
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    await getDb().transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(sacramentalRequests)
        .where(eq(sacramentalRequests.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Sacramental request not found");

      if (existing.status === "COMPLETED") {
        throw new HttpError(409, "Completed sacramental requests cannot be deleted");
      }
      if (existing.officialReceiptId !== null) {
        throw new HttpError(409, "Cannot delete a sacramental request linked to an Official Receipt");
      }

      const linkedReg = await tx
        .select({ id: sacramentalRegisters.id })
        .from(sacramentalRegisters)
        .where(eq(sacramentalRegisters.requestId, id))
        .limit(1);
      if (linkedReg[0]) {
        throw new HttpError(409, "Cannot delete a sacramental request linked to a canonical register entry");
      }

      try {
        await tx.delete(sacramentalRequests).where(eq(sacramentalRequests.id, id));
      } catch (err) {
        if (extractPgCode(err) === "23503") {
          throw new HttpError(
            409,
            "Cannot delete sacramental request referenced by receipts or register records."
          );
        }
        throw err;
      }

      await emitOutboxEvent(tx, {
        entityType: "sacramental_requests",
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
        action: "SACRAMENT_DELETED",
        entityType: "sacramental_requests",
        entityId: id,
        beforeState: {
          trackingCode: existing.trackingCode,
          status: existing.status,
          applicantName: existing.applicantName,
        },
        originNode,
      });
    });

    return jsonOk({ deleted: true, id });
  } catch (err) {
    return jsonError(err);
  }
}
