import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { facilities, ministries } from "@/db/schema/base-lookup";
import { parishEvents } from "@/db/schema/facilities-registry";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { extractPgCode, HttpError, jsonError, jsonOk } from "@/lib/http";
import { safeRevalidatePaths } from "@/lib/revalidate";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidUuid } from "@/lib/time-slots";
import "@/lib/facilities/sync-applier";

const patchEventSchema = z
  .object({
    title: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().min(2).max(2000).optional(),
    startsAt: z.string().datetime().optional(),
    endsAt: z.string().datetime().optional(),
    facilityId: z.string().uuid().nullable().optional(),
    ministryId: z.string().uuid().nullable().optional(),
    isPublic: z.boolean().optional(),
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
      throw new HttpError(400, "Invalid parish event ID");
    }

    const rows = await getDb()
      .select()
      .from(parishEvents)
      .where(eq(parishEvents.id, id))
      .limit(1);
    if (!rows[0]) throw new HttpError(404, "Parish event not found");

    return jsonOk({ event: rows[0] });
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
      throw new HttpError(400, "Invalid parish event ID");
    }
    const body = patchEventSchema.parse(await req.json());
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();
    const db = getDb();

    const updated = await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(parishEvents)
        .where(eq(parishEvents.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Parish event not found");

      if (body.facilityId && body.facilityId !== existing.facilityId) {
        const fac = await tx
          .select({ id: facilities.id })
          .from(facilities)
          .where(and(eq(facilities.id, body.facilityId), eq(facilities.isActive, true)))
          .limit(1);
        if (!fac[0]) throw new HttpError(404, "Selected facility not found or inactive");
      }
      if (body.ministryId && body.ministryId !== existing.ministryId) {
        const min = await tx
          .select({ id: ministries.id })
          .from(ministries)
          .where(and(eq(ministries.id, body.ministryId), eq(ministries.isActive, true)))
          .limit(1);
        if (!min[0]) throw new HttpError(404, "Selected ministry not found or inactive");
      }

      const nextStartsAt = body.startsAt ? new Date(body.startsAt) : existing.startsAt;
      const nextEndsAt = body.endsAt ? new Date(body.endsAt) : existing.endsAt;
      if (nextEndsAt <= nextStartsAt) {
        throw new HttpError(400, "Event end time must be strictly after start time");
      }

      const rows = await tx
        .update(parishEvents)
        .set({
          title: body.title ?? existing.title,
          description: body.description ?? existing.description,
          startsAt: nextStartsAt,
          endsAt: nextEndsAt,
          facilityId: body.facilityId !== undefined ? body.facilityId : existing.facilityId,
          ministryId: body.ministryId !== undefined ? body.ministryId : existing.ministryId,
          isPublic: body.isPublic !== undefined ? body.isPublic : existing.isPublic,
          updatedAt: now,
        })
        .where(eq(parishEvents.id, id))
        .returning();

      await emitOutboxEvent(tx, {
        entityType: "parish_events",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: {
          ...rows[0],
          startsAt: rows[0].startsAt.toISOString(),
          endsAt: rows[0].endsAt.toISOString(),
          updatedAt: now.toISOString(),
        },
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "PARISH_EVENT_UPDATED",
        entityType: "parish_events",
        entityId: id,
        beforeState: {
          title: existing.title,
          startsAt: existing.startsAt.toISOString(),
          endsAt: existing.endsAt.toISOString(),
          isPublic: existing.isPublic,
        },
        afterState: {
          title: rows[0].title,
          startsAt: rows[0].startsAt.toISOString(),
          endsAt: rows[0].endsAt.toISOString(),
          isPublic: rows[0].isPublic,
        },
        originNode,
      });

      return rows[0];
    });

    safeRevalidatePaths(["/", "/facilities"]);
    return jsonOk({ event: updated });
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
      throw new HttpError(400, "Invalid parish event ID");
    }
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    await getDb().transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(parishEvents)
        .where(eq(parishEvents.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Parish event not found");

      try {
        await tx.delete(parishEvents).where(eq(parishEvents.id, id));
      } catch (err) {
        if (extractPgCode(err) === "23503") {
          throw new HttpError(409, "Cannot delete parish event while referenced by other records.");
        }
        throw err;
      }

      await emitOutboxEvent(tx, {
        entityType: "parish_events",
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
        action: "PARISH_EVENT_DELETED",
        entityType: "parish_events",
        entityId: id,
        beforeState: {
          title: existing.title,
          startsAt: existing.startsAt.toISOString(),
          endsAt: existing.endsAt.toISOString(),
        },
        originNode,
      });
    });

    return jsonOk({ deleted: true, id });
  } catch (err) {
    return jsonError(err);
  }
}
