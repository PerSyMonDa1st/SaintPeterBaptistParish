import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { massIntentions, massSchedules } from "@/db/schema/masses";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { MAX_CENTAVOS } from "@/lib/finance/centavos";
import { extractPgCode, HttpError, jsonError, jsonOk } from "@/lib/http";
import { enqueueNotification } from "@/lib/notifications/enqueue";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidCalendarDate, isValidClockTime, isValidUuid } from "@/lib/time-slots";
import "@/lib/masses/sync-applier";

const patchIntentionSchema = z
  .object({
    status: z
      .enum(["PENDING_APPROVAL", "PENDING_REVIEW", "CONFIRMED", "OFFERED", "CANCELLED"])
      .optional(),
    massScheduleId: z.string().uuid().nullable().optional(),
    targetMassDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine(isValidCalendarDate, "Invalid calendar date")
      .optional(),
    targetMassTime: z
      .string()
      .regex(/^\d{2}:\d{2}(:\d{2})?$/)
      .refine(isValidClockTime, "Invalid clock time")
      .optional(),
    intentionType: z
      .enum(["THANKSGIVING", "SOUL", "PETITION", "HEALING", "BIRTHDAY", "ANNIVERSARY"])
      .optional(),
    offeredFor: z.string().trim().min(2).max(500).optional(),
    requestedByName: z.string().trim().min(2).max(160).optional(),
    requestedByEmail: z.union([z.string().trim().email().max(255), z.literal(""), z.null()]).optional(),
    stipendCentavos: z.number().int().nonnegative().max(MAX_CENTAVOS).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field must be provided" });

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireStaffCapability(req, "masses:read");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid Mass intention ID");
    }

    const rows = await getDb().select().from(massIntentions).where(eq(massIntentions.id, id)).limit(1);
    if (!rows[0]) throw new HttpError(404, "Mass intention not found");
    return jsonOk({ intention: rows[0] });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "masses:manage");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid Mass intention ID");
    }
    const body = patchIntentionSchema.parse(await req.json());
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();
    const db = getDb();

    if (body.massScheduleId) {
      const sched = await db
        .select({ id: massSchedules.id })
        .from(massSchedules)
        .where(eq(massSchedules.id, body.massScheduleId))
        .limit(1);
      if (!sched[0]) throw new HttpError(404, "Selected Mass schedule not found");
    }

    const updated = await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(massIntentions)
        .where(eq(massIntentions.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Mass intention not found");

      if (existing.status === "OFFERED") {
        throw new HttpError(409, "Offered Mass intentions are final and cannot be modified");
      }

      const nextStatus = body.status ?? existing.status;
      if (body.status === "OFFERED" && existing.status !== "CONFIRMED") {
        throw new HttpError(409, "Only confirmed Mass intentions can be marked offered");
      }

      const normalizedTime = body.targetMassTime
        ? body.targetMassTime.length === 5
          ? `${body.targetMassTime}:00`
          : body.targetMassTime
        : existing.targetMassTime;
      const normalizedEmail =
        body.requestedByEmail !== undefined
          ? body.requestedByEmail?.trim()
            ? body.requestedByEmail.trim()
            : null
          : existing.requestedByEmail;

      const statusChanged = nextStatus !== existing.status;
      const rows = await tx
        .update(massIntentions)
        .set({
          status: nextStatus,
          massScheduleId:
            body.massScheduleId !== undefined ? body.massScheduleId : existing.massScheduleId,
          targetMassDate: body.targetMassDate ?? existing.targetMassDate,
          targetMassTime: normalizedTime,
          intentionType: body.intentionType ?? existing.intentionType,
          offeredFor: body.offeredFor ?? existing.offeredFor,
          requestedByName: body.requestedByName ?? existing.requestedByName,
          requestedByEmail: normalizedEmail,
          stipendCentavos:
            body.stipendCentavos !== undefined ? body.stipendCentavos : existing.stipendCentavos,
          approvedBy:
            statusChanged && nextStatus !== "CANCELLED" ? user.id : existing.approvedBy,
          updatedAt: now,
        })
        .where(eq(massIntentions.id, id))
        .returning();

      await emitOutboxEvent(tx, {
        entityType: "mass_intentions",
        entityId: id,
        operation: statusChanged ? "STATE_TRANSITION" : "UPSERT",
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
        action: statusChanged ? `MASS_INTENTION_${nextStatus}` : "MASS_INTENTION_UPDATED",
        entityType: "mass_intentions",
        entityId: id,
        beforeState: {
          status: existing.status,
          targetMassDate: existing.targetMassDate,
          targetMassTime: existing.targetMassTime,
          offeredFor: existing.offeredFor,
        },
        afterState: {
          status: rows[0].status,
          targetMassDate: rows[0].targetMassDate,
          targetMassTime: rows[0].targetMassTime,
          offeredFor: rows[0].offeredFor,
        },
        originNode,
      });

      if (statusChanged) {
        await enqueueNotification(tx, {
          recipient: rows[0].requestedByEmail,
          templateName: "BOOKING_STATUS_UPDATED",
          entityId: id,
          eventVersion: `${nextStatus}_${now.getTime()}`,
          templateVars: {
            title: `Mass Intention (${rows[0].targetMassDate})`,
            trackingCode: rows[0].trackingCode,
            status: nextStatus,
          },
          originNode,
        });
      }

      return rows[0];
    });

    return jsonOk({ intention: updated });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "masses:manage");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid Mass intention ID");
    }
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    await getDb().transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(massIntentions)
        .where(eq(massIntentions.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Mass intention not found");

      if (existing.status === "OFFERED") {
        throw new HttpError(409, "Offered Mass intentions cannot be deleted");
      }
      if (existing.donationId !== null) {
        throw new HttpError(409, "Cannot delete a Mass intention linked to a donation");
      }

      try {
        await tx.delete(massIntentions).where(eq(massIntentions.id, id));
      } catch (err) {
        if (extractPgCode(err) === "23503") {
          throw new HttpError(409, "Cannot delete Mass intention referenced by donation or ledger records.");
        }
        throw err;
      }

      await emitOutboxEvent(tx, {
        entityType: "mass_intentions",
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
        action: "MASS_INTENTION_DELETED",
        entityType: "mass_intentions",
        entityId: id,
        beforeState: {
          trackingCode: existing.trackingCode,
          status: existing.status,
          offeredFor: existing.offeredFor,
        },
        originNode,
      });
    });

    return jsonOk({ deleted: true, id });
  } catch (err) {
    return jsonError(err);
  }
}
