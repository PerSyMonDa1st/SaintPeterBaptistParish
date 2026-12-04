import { NextRequest } from "next/server";
import { asc, desc } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { massIntentions, massSchedules } from "@/db/schema/masses";
import { writeAuditLog } from "@/lib/audit";
import { hasCapability, requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { jsonError, jsonOk } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import { safeRevalidatePaths } from "@/lib/revalidate";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidCalendarDate, isValidClockTime } from "@/lib/time-slots";
import "@/lib/masses/sync-applier";

const scheduleSchema = z
  .object({
    title: z.string().trim().min(2).max(120),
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
      .refine(isValidClockTime, "Invalid clock time"),
    language: z.string().trim().min(2).max(40).default("Tagalog"),
    isLivestreamed: z.boolean().default(false),
  })
  .refine(
    (v) => {
      const hasDay = v.dayOfWeek !== null && v.dayOfWeek !== undefined;
      const hasSpecial = Boolean(v.specialDate && v.specialDate.trim() !== "");
      return hasDay !== hasSpecial;
    },
    { message: "Mass schedule must set either Day of Week or Special Date, not both or neither." }
  );

export async function GET(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "masses:read");
    const db = getDb();
    const [schedules, intentions] = await Promise.all([
      db
        .select()
        .from(massSchedules)
        .orderBy(
          asc(massSchedules.dayOfWeek),
          asc(massSchedules.specialDate),
          asc(massSchedules.startTimePht)
        ),
      db.select().from(massIntentions).orderBy(desc(massIntentions.createdAt)).limit(100),
    ]);
    return jsonOk({
      schedules,
      intentions,
      canManage: hasCapability(user.role, "masses:manage"),
    });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "masses:manage");
    const body = scheduleSchema.parse(await req.json());
    const id = uuidv7();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();
    const normalizedSpecialDate = body.specialDate?.trim() ? body.specialDate.trim() : null;
    const row = {
      id,
      title: body.title,
      dayOfWeek: body.dayOfWeek ?? null,
      specialDate: normalizedSpecialDate,
      startTimePht: body.startTimePht.length === 5 ? `${body.startTimePht}:00` : body.startTimePht,
      language: body.language,
      isLivestreamed: body.isLivestreamed,
      isActive: true,
      originNode,
      updatedAt: now,
    };

    await getDb().transaction(async (tx) => {
      await tx.insert(massSchedules).values(row);
      await emitOutboxEvent(tx, {
        entityType: "mass_schedules",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: { ...row, updatedAt: now.toISOString() },
      });
      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "MASS_SCHEDULE_CREATED",
        entityType: "mass_schedules",
        entityId: id,
        afterState: row,
        originNode,
      });
    });

    safeRevalidatePaths(["/", "/masses"]);
    return jsonOk({ schedule: row }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
