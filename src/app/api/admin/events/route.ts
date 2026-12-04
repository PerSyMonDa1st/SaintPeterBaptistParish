import { NextRequest } from "next/server";
import { and, desc, eq, getTableColumns } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { facilities, ministries } from "@/db/schema/base-lookup";
import { parishEvents } from "@/db/schema/facilities-registry";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import { safeRevalidatePaths } from "@/lib/revalidate";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import "@/lib/facilities/sync-applier";

const eventSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(2).max(2000),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  facilityId: z.string().uuid().nullable().optional(),
  ministryId: z.string().uuid().nullable().optional(),
  isPublic: z.boolean().default(true),
});

export async function GET(req: NextRequest) {
  try {
    await requireStaffCapability(req, "facilities:read");
    const rows = await getDb()
      .select({
        ...getTableColumns(parishEvents),
        facilityName: facilities.name,
        ministryName: ministries.name,
      })
      .from(parishEvents)
      .leftJoin(facilities, eq(parishEvents.facilityId, facilities.id))
      .leftJoin(ministries, eq(parishEvents.ministryId, ministries.id))
      .orderBy(desc(parishEvents.startsAt))
      .limit(100);
    return jsonOk({ events: rows });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "facilities:manage");
    const body = eventSchema.parse(await req.json());
    const startsAt = new Date(body.startsAt);
    const endsAt = new Date(body.endsAt);
    if (endsAt <= startsAt) {
      throw new HttpError(400, "Event end time must be strictly after start time");
    }

    const db = getDb();
    if (body.facilityId) {
      const fac = await db
        .select({ id: facilities.id })
        .from(facilities)
        .where(and(eq(facilities.id, body.facilityId), eq(facilities.isActive, true)))
        .limit(1);
      if (!fac[0]) throw new HttpError(404, "Selected facility not found or inactive");
    }
    if (body.ministryId) {
      const min = await db
        .select({ id: ministries.id })
        .from(ministries)
        .where(and(eq(ministries.id, body.ministryId), eq(ministries.isActive, true)))
        .limit(1);
      if (!min[0]) throw new HttpError(404, "Selected ministry not found or inactive");
    }

    const id = uuidv7();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();
    const row = {
      id,
      title: body.title,
      description: body.description,
      startsAt,
      endsAt,
      facilityId: body.facilityId ?? null,
      ministryId: body.ministryId ?? null,
      isPublic: body.isPublic,
      publishedBy: user.id,
      originNode,
      updatedAt: now,
    };

    await db.transaction(async (tx) => {
      await tx.insert(parishEvents).values(row);
      await emitOutboxEvent(tx, {
        entityType: "parish_events",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: {
          ...row,
          startsAt: row.startsAt.toISOString(),
          endsAt: row.endsAt.toISOString(),
          updatedAt: now.toISOString(),
        },
      });
      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "PARISH_EVENT_PUBLISHED",
        entityType: "parish_events",
        entityId: id,
        afterState: { title: body.title, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString() },
        originNode,
      });
    });

    safeRevalidatePaths(["/", "/facilities"]);
    return jsonOk({ event: row }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
