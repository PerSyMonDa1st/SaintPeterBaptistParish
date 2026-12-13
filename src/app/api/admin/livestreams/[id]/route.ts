import { NextRequest } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { livestreamSessions, massSchedules } from "@/db/schema/masses";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { extractPgCode, HttpError, jsonError, jsonOk } from "@/lib/http";
import { resolveAndSanitizeLivestreamUrl, type LivestreamPlatform } from "@/lib/livestream/embed";
import { safeRevalidatePaths } from "@/lib/revalidate";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidUuid } from "@/lib/time-slots";
import "@/lib/masses/sync-applier";

const patchStreamSchema = z
  .object({
    title: z.string().trim().min(2).max(160).optional(),
    platform: z.enum(["YOUTUBE", "FACEBOOK"]).optional(),
    sourceUrl: z.string().trim().url().optional(),
    massScheduleId: z.string().uuid().nullable().optional(),
    scheduledStartAt: z.string().datetime().optional(),
    status: z.enum(["SCHEDULED", "LIVE", "ARCHIVED"]).optional(),
    celebrantName: z.string().trim().max(160).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field must be provided" });

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireStaffCapability(req, "livestream:manage");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid livestream session ID");
    }

    const rows = await getDb()
      .select()
      .from(livestreamSessions)
      .where(eq(livestreamSessions.id, id))
      .limit(1);
    if (!rows[0]) throw new HttpError(404, "Livestream session not found");

    return jsonOk({ stream: rows[0] });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "livestream:manage");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid livestream session ID");
    }
    const body = patchStreamSchema.parse(await req.json());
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
        .from(livestreamSessions)
        .where(eq(livestreamSessions.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Livestream session not found");

      const nextPlatform = (body.platform ?? existing.platform) as LivestreamPlatform;
      const nextSourceUrl = body.sourceUrl ?? existing.sourceUrl;
      let nextEmbedUrl = existing.embedUrl;

      if (body.platform !== undefined || body.sourceUrl !== undefined) {
        try {
          nextEmbedUrl = await resolveAndSanitizeLivestreamUrl(nextPlatform, nextSourceUrl);
        } catch (e) {
          throw new HttpError(400, e instanceof Error ? e.message : "Invalid livestream URL");
        }
      }

      const nextStatus = body.status ?? existing.status;
      if (nextStatus === "LIVE") {
        const archived = await tx
          .update(livestreamSessions)
          .set({ status: "ARCHIVED", updatedAt: now })
          .where(and(eq(livestreamSessions.status, "LIVE"), ne(livestreamSessions.id, id)))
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

      const normalizedCelebrant =
        body.celebrantName !== undefined
          ? body.celebrantName?.trim()
            ? body.celebrantName.trim()
            : null
          : existing.celebrantName;

      const rows = await tx
        .update(livestreamSessions)
        .set({
          title: body.title ?? existing.title,
          platform: nextPlatform,
          sourceUrl: nextSourceUrl,
          embedUrl: nextEmbedUrl,
          massScheduleId:
            body.massScheduleId !== undefined ? body.massScheduleId : existing.massScheduleId,
          scheduledStartAt: body.scheduledStartAt
            ? new Date(body.scheduledStartAt)
            : existing.scheduledStartAt,
          status: nextStatus,
          celebrantName: normalizedCelebrant,
          updatedAt: now,
        })
        .where(eq(livestreamSessions.id, id))
        .returning();

      await emitOutboxEvent(tx, {
        entityType: "livestream_sessions",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: {
          ...rows[0],
          scheduledStartAt: rows[0].scheduledStartAt.toISOString(),
          updatedAt: now.toISOString(),
        },
      });

      const statusChanged = nextStatus !== existing.status;
      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: statusChanged ? `LIVESTREAM_${nextStatus}` : "LIVESTREAM_UPDATED",
        entityType: "livestream_sessions",
        entityId: id,
        beforeState: {
          title: existing.title,
          platform: existing.platform,
          sourceUrl: existing.sourceUrl,
          status: existing.status,
        },
        afterState: {
          title: rows[0].title,
          platform: rows[0].platform,
          sourceUrl: rows[0].sourceUrl,
          status: rows[0].status,
        },
        originNode,
      });

      return rows[0];
    });

    safeRevalidatePaths(["/", "/live"]);
    return jsonOk({ stream: updated });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "livestream:manage");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid livestream session ID");
    }
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    await getDb().transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(livestreamSessions)
        .where(eq(livestreamSessions.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Livestream session not found");

      if (existing.status === "LIVE") {
        throw new HttpError(409, "Archive the live broadcast before deleting it");
      }

      try {
        await tx.delete(livestreamSessions).where(eq(livestreamSessions.id, id));
      } catch (err) {
        if (extractPgCode(err) === "23503") {
          throw new HttpError(409, "Cannot delete livestream session while referenced by other records.");
        }
        throw err;
      }

      await emitOutboxEvent(tx, {
        entityType: "livestream_sessions",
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
        action: "LIVESTREAM_DELETED",
        entityType: "livestream_sessions",
        entityId: id,
        beforeState: {
          title: existing.title,
          platform: existing.platform,
          status: existing.status,
        },
        originNode,
      });
    });

    safeRevalidatePaths(["/", "/live"]);
    return jsonOk({ deleted: true, id });
  } catch (err) {
    return jsonError(err);
  }
}
