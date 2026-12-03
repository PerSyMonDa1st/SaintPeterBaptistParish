import { NextRequest } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { staffUsers } from "@/db/schema/auth";
import { ministries } from "@/db/schema/base-lookup";
import { writeAuditLog } from "@/lib/audit";
import { hashPassword } from "@/lib/auth/password";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import { emitOutboxEvent } from "@/lib/sync/outbox";

const createStaffSchema = z
  .object({
    email: z.string().trim().email(),
    fullName: z.string().trim().min(2).max(160),
    honorific: z.string().trim().max(32).nullable().optional(),
    titleLabel: z.string().trim().max(80).nullable().optional(),
    password: z.string().min(8),
    role: z.enum(["SUPER_ADMIN", "PARISH_PRIEST", "SECRETARY_STAFF", "TREASURER_FINANCE", "MINISTRY_LEAD"]),
    ministryId: z.string().uuid().nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.role === "MINISTRY_LEAD" && !val.ministryId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["ministryId"],
        message: "Ministry assignment is required for MINISTRY_LEAD role",
      });
    }
  });

export async function GET(req: NextRequest) {
  try {
    await requireStaffCapability(req, "staff:read");
    const rows = await getDb()
      .select({
        id: staffUsers.id,
        email: staffUsers.email,
        fullName: staffUsers.fullName,
        honorific: staffUsers.honorific,
        titleLabel: staffUsers.titleLabel,
        role: staffUsers.role,
        ministryId: staffUsers.ministryId,
        ministryName: ministries.name,
        isActive: staffUsers.isActive,
        createdAt: staffUsers.createdAt,
      })
      .from(staffUsers)
      .leftJoin(ministries, eq(staffUsers.ministryId, ministries.id))
      .orderBy(asc(staffUsers.fullName));
    return jsonOk({ staff: rows });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireStaffCapability(req, "staff:manage");
    const body = createStaffSchema.parse(await req.json());
    const db = getDb();

    let ministryName: string | null = null;
    if (body.ministryId) {
      const minRows = await db
        .select({ id: ministries.id, name: ministries.name })
        .from(ministries)
        .where(eq(ministries.id, body.ministryId))
        .limit(1);
      if (!minRows[0]) {
        throw new HttpError(400, "Selected ministry does not exist");
      }
      ministryName = minRows[0].name;
    }

    const id = uuidv7();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();
    const passwordHash = await hashPassword(body.password);
    const trimmedHonorific = body.honorific?.trim() ? body.honorific.trim() : null;
    const trimmedTitleLabel = body.titleLabel?.trim() ? body.titleLabel.trim() : null;
    const resolvedHonorific =
      trimmedHonorific ?? (body.role === "PARISH_PRIEST" ? "Rev. Fr." : null);
    const resolvedTitleLabel =
      trimmedTitleLabel ?? (body.role === "PARISH_PRIEST" ? "Parish Priest" : null);

    const row = {
      id,
      email: body.email.trim().toLowerCase(),
      fullName: body.fullName,
      honorific: resolvedHonorific,
      titleLabel: resolvedTitleLabel,
      passwordHash,
      role: body.role,
      ministryId: body.ministryId ?? null,
      isActive: true,
      originNode,
      updatedAt: now,
      createdAt: now,
    };

    await db.transaction(async (tx) => {
      await tx.insert(staffUsers).values(row);
      await emitOutboxEvent(tx, {
        entityType: "staff_users",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: { ...row, updatedAt: now.toISOString(), createdAt: now.toISOString() },
      });
      await writeAuditLog(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "STAFF_USER_CREATED",
        entityType: "staff_users",
        entityId: id,
        afterState: {
          email: row.email,
          role: row.role,
          honorific: row.honorific,
          titleLabel: row.titleLabel,
          ministryId: row.ministryId,
        },
        originNode,
      });
    });

    return jsonOk(
      {
        staff: {
          id: row.id,
          email: row.email,
          fullName: row.fullName,
          honorific: row.honorific,
          titleLabel: row.titleLabel,
          role: row.role,
          ministryId: row.ministryId,
          ministryName,
          isActive: row.isActive,
        },
      },
      201
    );
  } catch (err) {
    return jsonError(err);
  }
}
