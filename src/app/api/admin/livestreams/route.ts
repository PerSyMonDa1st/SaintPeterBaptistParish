import { NextRequest } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { livestreamSessions, massSchedules } from "@/db/schema/masses";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import { resolveAndSanitizeLivestreamUrl } from "@/lib/livestream/embed";
import { safeRevalidatePaths } from "@/lib/revalidate";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import "@/lib/masses/sync-applier";

const createStreamSchema = z.object({
  title: z.string().trim().min(2).max(160),
  platform: z.enum(["YOUTUBE", "FACEBOOK"]),
  sourceUrl: z.string().trim().url(),
  massScheduleId: z.string().uuid().nullable().optional(),
  scheduledStartAt: z.string().datetime(),
  status: z.enum(["SCHEDULED", "LIVE", "ARCHIVED"]).default("SCHEDULED"),
  celebrantName: z.string().trim().max(160).nullable().optional(),
});

export async function GET(req: NextRequest) {
  try {
    await requireStaffCapability(req, "livestream:manage");
    const db = getDb();
    const [rows, schedules] = await Promise.all([
      db
        .select()
        .from(livestreamSessions)
        .orderBy(desc(livestreamSessions.scheduledStartAt))
        .limit(50),
      db
        .select({
          id: massSchedules.id,
          title: massSchedules.title,
          dayOfWeek: massSchedules.dayOfWeek,
          startTimePht: massSchedules.startTimePht,
        })
        .from(massSchedules)
        .where(eq(massSchedules.isActive, true))
        .orderBy(asc(massSchedules.dayOfWeek), asc(massSchedules.startTimePht)),
    ]);
    return jsonOk({ streams: rows, schedules });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "livestream:manage");
    const body = createStreamSchema.parse(await req.json());

    let embedUrl: string;
    try {
      embedUrl = await resolveAndSanitizeLivestreamUrl(body.platform, body.sourceUrl);
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : "Invalid livestream URL");
    }

    const db = getDb();
    if (body.massScheduleId) {
      const sched = await db
        .select({ id: massSchedules.id })
        .from(massSchedules)
        .where(eq(massSchedules.id, body.massScheduleId))
        .limit(1);
      if (!sched[0]) throw new HttpError(404, "Selected Mass schedule not found");
    }

    const id = uuidv7();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();
    const normalizedCelebrant = body.celebrantName?.trim() ? body.celebrantName.trim() : null;
    const row = {
      id,
      title: body.title,
      platform: body.platform,
      sourceUrl: body.sourceUrl,
      embedUrl,
      massScheduleId: body.massScheduleId ?? null,
      scheduledStartAt: new Date(body.scheduledStartAt),
      status: body.status,
      celebrantName: normalizedCelebrant,
      publishedBy: user.id,
      originNode,
      updatedAt: now,
    };

    await db.transaction(async (tx) => {
      if (body.status === "LIVE") {
        const archived = await tx
          .update(livestreamSessions)
          .set({ status: "ARCHIVED", updatedAt: now })
          .where(eq(livestreamSessions.status, "LIVE"))
          .returning();

        for (const prev of archived) {
          await emitOutboxEvent(tx, {
            entityType: "livestream_sessions",
            entityId: prev.id,
            operation: "UPSERT",
            originNode,
            payload: {
              ...prev,
              scheduledStartAt: prev.scheduledStartAt.toISOString(),
              updatedAt: now.toISOString(),
            },
          });
          await writeAuditLog(tx, {
            actorId: user.id,
            actorRole: user.role,
            action: "LIVESTREAM_AUTO_ARCHIVED",
            entityType: "livestream_sessions",
            entityId: prev.id,
            beforeState: { status: "LIVE" },
            afterState: { status: "ARCHIVED" },
            originNode,
          });
        }
      }

      await tx.insert(livestreamSessions).values(row);
      await emitOutboxEvent(tx, {
        entityType: "livestream_sessions",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: {
          ...row,
          scheduledStartAt: row.scheduledStartAt.toISOString(),
          updatedAt: now.toISOString(),
        },
      });
      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "LIVESTREAM_PUBLISHED",
        entityType: "livestream_sessions",
        entityId: id,
        afterState: { title: body.title, platform: body.platform, status: body.status },
        originNode,
      });
    });

    safeRevalidatePaths(["/", "/live"]);
    return jsonOk({ stream: row }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
