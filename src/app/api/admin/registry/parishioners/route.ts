import { NextRequest } from "next/server";
import { and, asc, eq, ilike, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { families, ministryMemberships, parishioners } from "@/db/schema/facilities-registry";
import { writeAuditLog } from "@/lib/audit";
import { hasCapability, requireStaffUser } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidCalendarDate } from "@/lib/time-slots";
import "@/lib/facilities/sync-applier";

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, "\\$&");
}

const optionalCalendarDate = z
  .union([
    z.string().refine(isValidCalendarDate, "Invalid calendar date (YYYY-MM-DD)"),
    z.literal(""),
    z.null(),
  ])
  .optional();

const optionalEmail = z.union([z.string().trim().max(255).email(), z.literal(""), z.null()]).optional();

const parishionerSchema = z.object({
  familyId: z.string().uuid().nullable().optional(),
  newFamily: z
    .object({
      familyName: z.string().trim().min(2).max(160),
      barangayZone: z.string().trim().max(80).nullable().optional(),
      primaryPhone: z.string().trim().max(40).nullable().optional(),
    })
    .nullable()
    .optional(),
  firstName: z.string().trim().min(1).max(80),
  middleName: z.string().trim().max(80).nullable().optional(),
  lastName: z.string().trim().min(1).max(80),
  birthDate: optionalCalendarDate,
  email: optionalEmail,
  phone: z.string().trim().max(40).nullable().optional(),
  householdRole: z.string().trim().max(40).nullable().optional(),
});

function buildSearchCondition(q: string, includePii = true) {
  const pattern = `%${escapeLike(q)}%`;
  const nameConds = [
    ilike(parishioners.lastName, pattern),
    ilike(parishioners.firstName, pattern),
    sql`(${parishioners.firstName} || ' ' || ${parishioners.lastName}) ILIKE ${pattern}`,
    sql`(${parishioners.lastName} || ', ' || ${parishioners.firstName}) ILIKE ${pattern}`,
  ];
  return includePii
    ? or(...nameConds, ilike(parishioners.email, pattern), ilike(parishioners.phone, pattern))
    : or(...nameConds);
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireStaffUser(req);
    const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
    const db = getDb();
    const canManage = hasCapability(user.role, "registry:manage");

    if (hasCapability(user.role, "registry:read")) {
      const searchCond = q ? buildSearchCondition(q) : undefined;
      const rows = searchCond
        ? await db
            .select()
            .from(parishioners)
            .where(searchCond)
            .orderBy(asc(parishioners.lastName), asc(parishioners.firstName))
            .limit(200)
        : await db
            .select()
            .from(parishioners)
            .orderBy(asc(parishioners.lastName), asc(parishioners.firstName))
            .limit(200);
      return jsonOk({ parishioners: rows, canManage });
    }

    if (hasCapability(user.role, "registry:own_ministry") && user.ministryId) {
      const searchCond = q ? buildSearchCondition(q, false) : undefined;
      const baseCond = and(
        eq(ministryMemberships.ministryId, user.ministryId),
        eq(ministryMemberships.status, "ACTIVE")
      );
      const whereClause = searchCond ? and(baseCond, searchCond) : baseCond;
      const rows = await db
        .select({ parishioner: parishioners })
        .from(ministryMemberships)
        .innerJoin(parishioners, eq(ministryMemberships.parishionerId, parishioners.id))
        .where(whereClause)
        .orderBy(asc(parishioners.lastName), asc(parishioners.firstName))
        .limit(200);
      return jsonOk({
        parishioners: rows.map(({ parishioner }) => ({
          ...parishioner,
          birthDate: null,
          email: null,
          phone: null,
          familyId: null,
          householdRole: null,
        })),
        canManage,
      });
    }

    throw new HttpError(403, "Role not permitted to access parishioner directory");
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffUser(req);
    if (!hasCapability(user.role, "registry:manage")) {
      throw new HttpError(403, "Only parish admin/secretary may create parishioner profiles");
    }
    const body = parishionerSchema.parse(await req.json());
    const db = getDb();

    if (body.familyId) {
      const fam = await db
        .select({ id: families.id })
        .from(families)
        .where(eq(families.id, body.familyId))
        .limit(1);
      if (!fam[0]) throw new HttpError(404, "Selected family not found");
    }

    const id = uuidv7();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    const { parishionerRow, createdFamilyRow } = await db.transaction(async (tx) => {
      let resolvedFamilyId: string | null = body.familyId ?? null;
      let createdFamily: typeof families.$inferInsert | null = null;

      if (!resolvedFamilyId && body.newFamily) {
        const famId = uuidv7();
        createdFamily = {
          id: famId,
          familyName: body.newFamily.familyName,
          address: null,
          barangayZone: body.newFamily.barangayZone?.trim()
            ? body.newFamily.barangayZone.trim()
            : null,
          primaryPhone: body.newFamily.primaryPhone?.trim()
            ? body.newFamily.primaryPhone.trim()
            : null,
          primaryEmail: null,
          notes: null,
          originNode,
          updatedAt: now,
          createdAt: now,
        };
        await tx.insert(families).values(createdFamily);
        await emitOutboxEvent(tx, {
          entityType: "families",
          entityId: famId,
          operation: "UPSERT",
          originNode,
          payload: { ...createdFamily, updatedAt: now.toISOString(), createdAt: now.toISOString() },
        });
        await writeAuditLog(tx, {
          actorId: user.id,
          actorRole: user.role,
          action: "FAMILY_CREATED",
          entityType: "families",
          entityId: famId,
          afterState: { familyName: createdFamily.familyName },
          originNode,
        });
        resolvedFamilyId = famId;
      }

      const row = {
        id,
        familyId: resolvedFamilyId,
        firstName: body.firstName,
        middleName: body.middleName?.trim() ? body.middleName.trim() : null,
        lastName: body.lastName,
        birthDate: body.birthDate?.trim() ? body.birthDate.trim() : null,
        email: body.email?.trim() ? body.email.trim() : null,
        phone: body.phone?.trim() ? body.phone.trim() : null,
        householdRole: body.householdRole?.trim() ? body.householdRole.trim() : null,
        isActive: true,
        originNode,
        updatedAt: now,
        createdAt: now,
      };

      await tx.insert(parishioners).values(row);
      await emitOutboxEvent(tx, {
        entityType: "parishioners",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: { ...row, updatedAt: now.toISOString(), createdAt: now.toISOString() },
      });
      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "PARISHIONER_CREATED",
        entityType: "parishioners",
        entityId: id,
        afterState: { firstName: body.firstName, lastName: body.lastName, familyId: resolvedFamilyId },
        originNode,
      });

      return { parishionerRow: row, createdFamilyRow: createdFamily };
    });

    return jsonOk({ parishioner: parishionerRow, family: createdFamilyRow }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
