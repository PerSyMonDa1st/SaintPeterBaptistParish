import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { massOffertoryCounts } from "@/db/schema/finance";
import { livestreamSessions, massIntentions, massSchedules } from "@/db/schema/masses";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { extractPgCode, HttpError, jsonError, jsonOk } from "@/lib/http";
import { safeRevalidatePaths } from "@/lib/revalidate";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidCalendarDate, isValidClockTime, isValidUuid } from "@/lib/time-slots";
import "@/lib/masses/sync-applier";

const patchScheduleSchema = z
  .object({
    title: z.string().trim().min(2).max(120).optional(),
    dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
    specialDate: z
      .union([
        z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isValidCalendarDate, "Invalid calendar date"),
        z.literal(""),
        z.null(),
      ])
      .optional(),
    startTimePht: z
      .string()
      .regex(/^\d{2}:\d{2}(:\d{2})?$/)
      .refine(isValidClockTime, "Invalid clock time")
      .optional(),
    language: z.string().trim().min(2).max(40).optional(),
    isLivestreamed: z.boolean().optional(),
    isActive: z.boolean().optional(),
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
      throw new HttpError(400, "Invalid Mass schedule ID");
    }

    const rows = await getDb().select().from(massSchedules).where(eq(massSchedules.id, id)).limit(1);
    if (!rows[0]) throw new HttpError(404, "Mass schedule not found");
    return jsonOk({ schedule: rows[0] });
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
      throw new HttpError(400, "Invalid Mass schedule ID");
    }
    const body = patchScheduleSchema.parse(await req.json());
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    const updated = await getDb().transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(massSchedules)
        .where(eq(massSchedules.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Mass schedule not found");

      const nextSpecialDate =
        body.specialDate !== undefined
          ? body.specialDate?.trim()
            ? body.specialDate.trim()
            : null
          : existing.specialDate;

      const nextDayOfWeek = body.dayOfWeek !== undefined ? body.dayOfWeek : existing.dayOfWeek;

      if ((nextDayOfWeek !== null) === (nextSpecialDate !== null)) {
        throw new HttpError(
          400,
          "Mass schedule must set either Day of Week or Special Date, not both or neither."
        );
      }

      const nextStartTime = body.startTimePht
        ? body.startTimePht.length === 5
          ? `${body.startTimePht}:00`
          : body.startTimePht
        : existing.startTimePht;

      const nextIsActive = body.isActive !== undefined ? body.isActive : existing.isActive;

      const rows = await tx
        .update(massSchedules)
        .set({
          title: body.title ?? existing.title,
          dayOfWeek: nextDayOfWeek,
          specialDate: nextSpecialDate,
          startTimePht: nextStartTime,
          language: body.language ?? existing.language,
          isLivestreamed:
            body.isLivestreamed !== undefined ? body.isLivestreamed : existing.isLivestreamed,
          isActive: nextIsActive,
          updatedAt: now,
        })
        .where(eq(massSchedules.id, id))
        .returning();

      await emitOutboxEvent(tx, {
        entityType: "mass_schedules",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: { ...rows[0], updatedAt: now.toISOString() },
      });

      const action =
        body.isActive !== undefined && body.isActive !== existing.isActive
          ? nextIsActive
            ? "MASS_SCHEDULE_ACTIVATED"
            : "MASS_SCHEDULE_DEACTIVATED"
          : "MASS_SCHEDULE_UPDATED";

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action,
        entityType: "mass_schedules",
        entityId: id,
        beforeState: {
          title: existing.title,
          dayOfWeek: existing.dayOfWeek,
          specialDate: existing.specialDate,
          startTimePht: existing.startTimePht,
          language: existing.language,
          isLivestreamed: existing.isLivestreamed,
          isActive: existing.isActive,
        },
        afterState: {
          title: rows[0].title,
          dayOfWeek: rows[0].dayOfWeek,
          specialDate: rows[0].specialDate,
          startTimePht: rows[0].startTimePht,
          language: rows[0].language,
          isLivestreamed: rows[0].isLivestreamed,
          isActive: rows[0].isActive,
        },
        originNode,
      });

      return rows[0];
    });

    safeRevalidatePaths(["/", "/masses"]);
    return jsonOk({ schedule: updated });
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
      throw new HttpError(400, "Invalid Mass schedule ID");
    }
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    await getDb().transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(massSchedules)
        .where(eq(massSchedules.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Mass schedule not found");

      const [offRef, intRef, streamRef] = await Promise.all([
        tx
          .select({ id: massOffertoryCounts.id })
          .from(massOffertoryCounts)
          .where(eq(massOffertoryCounts.massScheduleId, id))
          .limit(1),
        tx
          .select({ id: massIntentions.id })
          .from(massIntentions)
          .where(eq(massIntentions.massScheduleId, id))
          .limit(1),
        tx
          .select({ id: livestreamSessions.id })
          .from(livestreamSessions)
          .where(eq(livestreamSessions.massScheduleId, id))
          .limit(1),
      ]);

      if (offRef[0] || intRef[0] || streamRef[0]) {
        throw new HttpError(
          409,
          "Cannot delete Mass schedule because it is referenced by offertory counts, intentions, or livestreams. Disable the schedule instead."
        );
      }

      try {
        await tx.delete(massSchedules).where(eq(massSchedules.id, id));
      } catch (err) {
        if (extractPgCode(err) === "23503") {
          throw new HttpError(
            409,
            "Cannot delete Mass schedule because it is referenced by offertory counts, intentions, or livestreams. Disable the schedule instead."
          );
        }
        throw err;
      }

      await emitOutboxEvent(tx, {
        entityType: "mass_schedules",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: { id, _deleted: true, updatedAt: now.toISOString() },
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "MASS_SCHEDULE_DELETED",
        entityType: "mass_schedules",
        entityId: id,
        beforeState: {
          title: existing.title,
          startTimePht: existing.startTimePht,
          language: existing.language,
        },
        originNode,
      });
    });

    safeRevalidatePaths(["/", "/masses"]);
    return jsonOk({ deleted: true, id });
  } catch (err) {
    return jsonError(err);
  }
}
