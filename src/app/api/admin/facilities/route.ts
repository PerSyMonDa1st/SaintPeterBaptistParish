import { NextRequest } from "next/server";
import { asc, desc, eq, getTableColumns } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { facilities, ministries } from "@/db/schema/base-lookup";
import { facilityReservations } from "@/db/schema/facilities-registry";
import { writeAuditLog } from "@/lib/audit";
import { hasCapability, requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { MAX_CENTAVOS } from "@/lib/finance/centavos";
import { jsonError, jsonOk } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import { safeRevalidatePaths } from "@/lib/revalidate";
import { emitOutboxEvent } from "@/lib/sync/outbox";

const facilitySchema = z.object({
  name: z.string().trim().min(2).max(120),
  capacity: z.number().int().positive().max(100000).nullable().optional(),
  suggestedFeeCentavos: z.number().int().nonnegative().max(MAX_CENTAVOS).default(0),
  isPublicBookable: z.boolean().default(true),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "facilities:read");
    const db = getDb();

    const reservationQuery = () =>
      db
        .select({
          ...getTableColumns(facilityReservations),
          facilityName: facilities.name,
          ministryName: ministries.name,
        })
        .from(facilityReservations)
        .leftJoin(facilities, eq(facilityReservations.facilityId, facilities.id))
        .leftJoin(ministries, eq(facilityReservations.ministryId, ministries.id));

    const [facRows, resRows, ministryRows] = await Promise.all([
      db.select().from(facilities).orderBy(asc(facilities.name)),
      user.role === "MINISTRY_LEAD"
        ? user.ministryId
          ? reservationQuery()
              .where(eq(facilityReservations.ministryId, user.ministryId))
              .orderBy(desc(facilityReservations.createdAt))
              .limit(100)
          : Promise.resolve([])
        : reservationQuery().orderBy(desc(facilityReservations.createdAt)).limit(100),
      db
        .select({
          id: ministries.id,
          name: ministries.name,
          category: ministries.category,
        })
        .from(ministries)
        .where(eq(ministries.isActive, true))
        .orderBy(asc(ministries.name)),
    ]);

    return jsonOk({
      facilities: facRows,
      reservations: resRows,
      ministries: ministryRows,
      canManage: hasCapability(user.role, "facilities:manage"),
      canRequestOwn: hasCapability(user.role, "facilities:request_own"),
      userMinistryId: user.ministryId,
    });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "facilities:manage");
    const body = facilitySchema.parse(await req.json());
    const id = uuidv7();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();
    const row = {
      id,
      name: body.name,
      capacity: body.capacity ?? null,
      suggestedFeeCentavos: body.suggestedFeeCentavos,
      isPublicBookable: body.isPublicBookable,
      isActive: true,
      originNode,
      updatedAt: now,
    };

    await getDb().transaction(async (tx) => {
      await tx.insert(facilities).values(row);
      await emitOutboxEvent(tx, {
        entityType: "facilities",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: { ...row, updatedAt: now.toISOString() },
      });
      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "FACILITY_CREATED",
        entityType: "facilities",
        entityId: id,
        afterState: row,
        originNode,
      });
    });

    safeRevalidatePaths(["/", "/facilities"]);
    return jsonOk({ facility: row }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
