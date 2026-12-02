import { NextRequest } from "next/server";
import { asc, eq, ilike, or } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { families, ministryMemberships, parishioners } from "@/db/schema/facilities-registry";
import { writeAuditLog } from "@/lib/audit";
import { hasCapability, requireStaffUser } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import "@/lib/facilities/sync-applier";

const parishionerSchema = z.object({
  familyId: z.string().uuid().nullable().optional(),
  firstName: z.string().trim().min(1).max(80),
  middleName: z.string().trim().max(80).nullable().optional(),
  lastName: z.string().trim().min(1).max(80),
  birthDate: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal(""), z.null()]).optional(),
  email: z.union([z.string().email(), z.literal(""), z.null()]).optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  householdRole: z.string().trim().max(40).nullable().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireStaffUser(req);
    const q = req.nextUrl.searchParams.get("q")?.trim();
    const db = getDb();
    const canManage = hasCapability(user.role, "registry:manage");

    if (hasCapability(user.role, "registry:read")) {
      const rows = q
        ? await db
            .select()
            .from(parishioners)
            .where(
              or(
                ilike(parishioners.lastName, `%${q}%`),
                ilike(parishioners.firstName, `%${q}%`),
                ilike(parishioners.email, `%${q}%`),
                ilike(parishioners.phone, `%${q}%`)
              )
            )
            .orderBy(asc(parishioners.lastName))
            .limit(200)
        : await db.select().from(parishioners).orderBy(asc(parishioners.lastName)).limit(200);
      return jsonOk({ parishioners: rows, canManage });
    }

    if (hasCapability(user.role, "registry:own_ministry") && user.ministryId) {
      const rows = await db
        .select({ parishioner: parishioners })
        .from(ministryMemberships)
        .innerJoin(parishioners, eq(ministryMemberships.parishionerId, parishioners.id))
        .where(eq(ministryMemberships.ministryId, user.ministryId))
        .limit(200);
      return jsonOk({ parishioners: rows.map((r) => r.parishioner), canManage });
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
    const row = {
      id,
      familyId: body.familyId ?? null,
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

    await db.transaction(async (tx) => {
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
        afterState: { firstName: body.firstName, lastName: body.lastName },
        originNode,
      });
    });

    return jsonOk({ parishioner: row }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
