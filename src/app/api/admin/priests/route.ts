import { NextRequest } from "next/server";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { staffUsers } from "@/db/schema/auth";
import { parishPriests } from "@/db/schema/priests";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import { safeRevalidatePaths } from "@/lib/revalidate";
import { sortPriestsByPrecedence } from "@/lib/staff-identity";
import { emitOutboxEvent } from "@/lib/sync/outbox";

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

const createPriestSchema = z.object({
  honorific: z.string().trim().min(1).max(32).default("Rev. Fr."),
  fullName: z.string().trim().min(2).max(160),
  clergyRole: z.enum([
    "PARISH_PRIEST",
    "PAROCHIAL_VICAR",
    "PARISH_ADMINISTRATOR",
    "RESIDENT_PRIEST",
    "GUEST_PRIEST",
  ]),
  assignmentStatus: z.enum(["CURRENT", "PAST"]).default("CURRENT"),
  termStart: z.string().trim().min(2).max(32),
  termEnd: z.string().trim().max(32).nullable().optional(),
  ordinationYear: z
    .union([z.coerce.number().int().min(1940).max(2100), z.literal(""), z.null()])
    .optional(),
  portraitUrl: portraitUrlSchema,
  bio: z.string().trim().max(2500).nullable().optional(),
  motto: z.string().trim().max(200).nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  staffUserId: z.string().uuid().nullable().optional(),
});

export async function GET(req: NextRequest) {
  try {
    await requireStaffCapability(req, "priests:manage");
    const db = getDb();
    const [rows, staffPriests] = await Promise.all([
      db.select().from(parishPriests),
      db
        .select({
          id: staffUsers.id,
          fullName: staffUsers.fullName,
          honorific: staffUsers.honorific,
          role: staffUsers.role,
        })
        .from(staffUsers)
        .where(
          and(
            eq(staffUsers.isActive, true),
            inArray(staffUsers.role, ["PARISH_PRIEST", "SUPER_ADMIN"])
          )
        )
        .orderBy(asc(staffUsers.fullName)),
    ]);

    return jsonOk({
      priests: sortPriestsByPrecedence(rows),
      staffPriests,
    });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireStaffCapability(req, "priests:manage");
    const body = createPriestSchema.parse(await req.json());
    const db = getDb();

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

    const id = uuidv7();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();
    const ordinationYear =
      typeof body.ordinationYear === "number" && Number.isFinite(body.ordinationYear)
        ? body.ordinationYear
        : null;

    const row = {
      id,
      honorific: body.honorific,
      fullName: body.fullName,
      clergyRole: body.clergyRole,
      assignmentStatus: body.assignmentStatus,
      termStart: body.termStart,
      termEnd: body.termEnd?.trim() ? body.termEnd.trim() : null,
      ordinationYear,
      portraitUrl: body.portraitUrl?.trim() ? body.portraitUrl.trim() : null,
      bio: body.bio?.trim() ? body.bio.trim() : null,
      motto: body.motto?.trim() ? body.motto.trim() : null,
      sortOrder: body.sortOrder,
      staffUserId: body.staffUserId ?? null,
      originNode,
      updatedAt: now,
      createdAt: now,
    };

    await db.transaction(async (tx) => {
      await tx.insert(parishPriests).values(row);
      await emitOutboxEvent(tx, {
        entityType: "parish_priests",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: {
          ...row,
          updatedAt: now.toISOString(),
          createdAt: now.toISOString(),
        },
      });
      await writeAuditLog(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "PRIEST_ASSIGNMENT_CREATED",
        entityType: "parish_priests",
        entityId: id,
        afterState: {
          honorific: row.honorific,
          fullName: row.fullName,
          clergyRole: row.clergyRole,
          assignmentStatus: row.assignmentStatus,
          termStart: row.termStart,
          termEnd: row.termEnd,
        },
        originNode,
      });
    });

    safeRevalidatePaths(["/", "/about", "/priests"]);
    return jsonOk({ priest: row }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
