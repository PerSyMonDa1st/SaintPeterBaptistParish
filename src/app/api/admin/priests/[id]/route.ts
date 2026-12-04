import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { staffUsers } from "@/db/schema/auth";
import { parishPriests } from "@/db/schema/priests";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { safeRevalidatePaths } from "@/lib/revalidate";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidUuid } from "@/lib/time-slots";

const portraitUrlSchema = z
  .string()
  .trim()
  .max(255)
  .refine((v) => {
    if (v === "") return true;
    if (v.startsWith("/images/")) {
      return !v.includes("..") && !v.includes("\\") && !/%2e|%2f|%5c/i.test(v);
    }
    try {
      return new URL(v).protocol === "https:";
    } catch {
      return false;
    }
  }, "Portrait URL must start with /images/ or a valid https:// URL")
  .nullable()
  .optional();

const updatePriestSchema = z
  .object({
    honorific: z.string().trim().min(1).max(32).optional(),
    fullName: z.string().trim().min(2).max(160).optional(),
    clergyRole: z
      .enum([
        "PARISH_PRIEST",
        "PAROCHIAL_VICAR",
        "PARISH_ADMINISTRATOR",
        "RESIDENT_PRIEST",
        "GUEST_PRIEST",
      ])
      .optional(),
    assignmentStatus: z.enum(["CURRENT", "PAST"]).optional(),
    termStart: z.string().trim().min(2).max(32).optional(),
    termEnd: z.string().trim().max(32).nullable().optional(),
    ordinationYear: z
      .union([z.coerce.number().int().min(1940).max(2100), z.literal(""), z.null()])
      .optional(),
    portraitUrl: portraitUrlSchema,
    bio: z.string().trim().max(2500).nullable().optional(),
    motto: z.string().trim().max(200).nullable().optional(),
    sortOrder: z.coerce.number().int().min(0).max(9999).optional(),
    staffUserId: z.string().uuid().nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field must be provided" });

function normalizeNullableText(val: string | null | undefined, prev: string | null): string | null {
  if (val === undefined) return prev;
  return val?.trim() ? val.trim() : null;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireStaffCapability(req, "priests:manage");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid priest record ID");
    }

    const rows = await getDb()
      .select()
      .from(parishPriests)
      .where(eq(parishPriests.id, id))
      .limit(1);
    if (!rows[0]) throw new HttpError(404, "Priest assignment record not found");
    return jsonOk({ priest: rows[0] });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireStaffCapability(req, "priests:manage");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid priest record ID");
    }

    const body = updatePriestSchema.parse(await req.json());
    const db = getDb();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    if (body.staffUserId) {
      const staffRow = await db
        .select({ id: staffUsers.id })
        .from(staffUsers)
        .where(eq(staffUsers.id, body.staffUserId))
        .limit(1);
      if (!staffRow[0]) {
        throw new HttpError(400, "Selected linked staff user does not exist");
      }
    }

    const updated = await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(parishPriests)
        .where(eq(parishPriests.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Priest assignment record not found");

      const nextOrdinationYear =
        body.ordinationYear === undefined
          ? existing.ordinationYear
          : typeof body.ordinationYear === "number" && Number.isFinite(body.ordinationYear)
            ? body.ordinationYear
            : null;

      const updatedValues = {
        honorific: body.honorific ?? existing.honorific,
        fullName: body.fullName ?? existing.fullName,
        clergyRole: body.clergyRole ?? existing.clergyRole,
        assignmentStatus: body.assignmentStatus ?? existing.assignmentStatus,
        termStart: body.termStart ?? existing.termStart,
        termEnd: normalizeNullableText(body.termEnd, existing.termEnd),
        ordinationYear: nextOrdinationYear,
        portraitUrl: normalizeNullableText(body.portraitUrl, existing.portraitUrl),
        bio: normalizeNullableText(body.bio, existing.bio),
        motto: normalizeNullableText(body.motto, existing.motto),
        sortOrder: body.sortOrder ?? existing.sortOrder,
        staffUserId: body.staffUserId !== undefined ? body.staffUserId : existing.staffUserId,
        originNode,
        updatedAt: now,
      };

      const rows = await tx
        .update(parishPriests)
        .set(updatedValues)
        .where(eq(parishPriests.id, id))
        .returning();

      await emitOutboxEvent(tx, {
        entityType: "parish_priests",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: {
          ...rows[0],
          updatedAt: now.toISOString(),
          createdAt: rows[0].createdAt.toISOString(),
        },
      });

      await writeAuditLog(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "PRIEST_ASSIGNMENT_UPDATED",
        entityType: "parish_priests",
        entityId: id,
        beforeState: {
          honorific: existing.honorific,
          fullName: existing.fullName,
          clergyRole: existing.clergyRole,
          assignmentStatus: existing.assignmentStatus,
          termStart: existing.termStart,
          termEnd: existing.termEnd,
          ordinationYear: existing.ordinationYear,
          portraitUrl: existing.portraitUrl,
          bio: existing.bio,
          motto: existing.motto,
          sortOrder: existing.sortOrder,
          staffUserId: existing.staffUserId,
        },
        afterState: {
          honorific: rows[0].honorific,
          fullName: rows[0].fullName,
          clergyRole: rows[0].clergyRole,
          assignmentStatus: rows[0].assignmentStatus,
          termStart: rows[0].termStart,
          termEnd: rows[0].termEnd,
          ordinationYear: rows[0].ordinationYear,
          portraitUrl: rows[0].portraitUrl,
          bio: rows[0].bio,
          motto: rows[0].motto,
          sortOrder: rows[0].sortOrder,
          staffUserId: rows[0].staffUserId,
        },
        originNode,
      });

      return rows[0];
    });

    safeRevalidatePaths(["/", "/about", "/priests"]);
    return jsonOk({ priest: updated });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireStaffCapability(req, "priests:manage");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid priest record ID");
    }

    const db = getDb();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(parishPriests)
        .where(eq(parishPriests.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Priest assignment record not found");

      await tx.delete(parishPriests).where(eq(parishPriests.id, id));

      await emitOutboxEvent(tx, {
        entityType: "parish_priests",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: {
          ...existing,
          _deleted: true,
          updatedAt: now.toISOString(),
          createdAt: existing.createdAt.toISOString(),
        },
      });

      await writeAuditLog(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "PRIEST_ASSIGNMENT_DELETED",
        entityType: "parish_priests",
        entityId: id,
        beforeState: {
          honorific: existing.honorific,
          fullName: existing.fullName,
          clergyRole: existing.clergyRole,
          assignmentStatus: existing.assignmentStatus,
        },
        originNode,
      });
    });

    safeRevalidatePaths(["/", "/about", "/priests"]);
    return jsonOk({ deleted: true, id });
  } catch (err) {
    return jsonError(err);
  }
}
