import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { families, ministryMemberships, parishioners } from "@/db/schema/facilities-registry";
import { donations, pledges } from "@/db/schema/finance";
import { sacramentalRegisters } from "@/db/schema/sacraments";
import { writeAuditLog } from "@/lib/audit";
import { hasCapability, requireStaffCapability, requireStaffUser } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { extractPgCode, HttpError, jsonError, jsonOk } from "@/lib/http";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidCalendarDate, isValidUuid } from "@/lib/time-slots";
import "@/lib/facilities/sync-applier";

const patchParishionerSchema = z
  .object({
    familyId: z.string().uuid().nullable().optional(),
    firstName: z.string().trim().min(1).max(80).optional(),
    middleName: z.string().trim().max(80).nullable().optional(),
    lastName: z.string().trim().min(1).max(80).optional(),
    birthDate: z
      .union([
        z.string().refine(isValidCalendarDate, "Invalid calendar date (YYYY-MM-DD)"),
        z.literal(""),
        z.null(),
      ])
      .optional(),
    email: z.union([z.string().trim().max(255).email(), z.literal(""), z.null()]).optional(),
    phone: z.string().trim().max(40).nullable().optional(),
    householdRole: z.string().trim().max(40).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field must be provided" });

function normalizeOpt(val: string | null | undefined, prev: string | null): string | null {
  if (val === undefined) return prev;
  return val?.trim() ? val.trim() : null;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffUser(req);
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid parishioner ID");
    }

    const db = getDb();
    const rows = await db.select().from(parishioners).where(eq(parishioners.id, id)).limit(1);
    const existing = rows[0];
    if (!existing) throw new HttpError(404, "Parishioner not found");

    if (hasCapability(user.role, "registry:read")) {
      return jsonOk({ parishioner: existing });
    }

    if (hasCapability(user.role, "registry:own_ministry") && user.ministryId) {
      const mem = await db
        .select({ id: ministryMemberships.id })
        .from(ministryMemberships)
        .where(
          and(
            eq(ministryMemberships.ministryId, user.ministryId),
            eq(ministryMemberships.parishionerId, id),
            eq(ministryMemberships.status, "ACTIVE")
          )
        )
        .limit(1);
      if (mem[0]) {
        return jsonOk({
          parishioner: {
            ...existing,
            birthDate: null,
            email: null,
            phone: null,
            familyId: null,
            householdRole: null,
          },
        });
      }
    }

    throw new HttpError(403, "Forbidden for this parishioner profile");
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "registry:manage");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid parishioner ID");
    }
    const body = patchParishionerSchema.parse(await req.json());
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();
    const db = getDb();

    if (body.familyId) {
      const fam = await db
        .select({ id: families.id })
        .from(families)
        .where(eq(families.id, body.familyId))
        .limit(1);
      if (!fam[0]) throw new HttpError(404, "Selected family not found");
    }

    const updated = await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(parishioners)
        .where(eq(parishioners.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Parishioner not found");

      const nextIsActive = body.isActive !== undefined ? body.isActive : existing.isActive;
      const rows = await tx
        .update(parishioners)
        .set({
          familyId: body.familyId !== undefined ? body.familyId : existing.familyId,
          firstName: body.firstName ?? existing.firstName,
          middleName: normalizeOpt(body.middleName, existing.middleName),
          lastName: body.lastName ?? existing.lastName,
          birthDate: normalizeOpt(body.birthDate, existing.birthDate),
          email: normalizeOpt(body.email, existing.email),
          phone: normalizeOpt(body.phone, existing.phone),
          householdRole: normalizeOpt(body.householdRole, existing.householdRole),
          isActive: nextIsActive,
          updatedAt: now,
        })
        .where(eq(parishioners.id, id))
        .returning();

      await emitOutboxEvent(tx, {
        entityType: "parishioners",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: {
          ...rows[0],
          updatedAt: now.toISOString(),
          createdAt: rows[0].createdAt.toISOString(),
        },
      });

      const action =
        body.isActive !== undefined && body.isActive !== existing.isActive
          ? nextIsActive
            ? "PARISHIONER_ACTIVATED"
            : "PARISHIONER_DEACTIVATED"
          : "PARISHIONER_UPDATED";

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action,
        entityType: "parishioners",
        entityId: id,
        beforeState: {
          firstName: existing.firstName,
          lastName: existing.lastName,
          isActive: existing.isActive,
        },
        afterState: {
          firstName: rows[0].firstName,
          lastName: rows[0].lastName,
          isActive: rows[0].isActive,
        },
        originNode,
      });

      return rows[0];
    });

    return jsonOk({ parishioner: updated });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "registry:manage");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid parishioner ID");
    }
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    await getDb().transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(parishioners)
        .where(eq(parishioners.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Parishioner not found");

      const [memRef, pledgeRef, donRef, regRef] = await Promise.all([
        tx
          .select({ id: ministryMemberships.id })
          .from(ministryMemberships)
          .where(eq(ministryMemberships.parishionerId, id))
          .limit(1),
        tx
          .select({ id: pledges.id })
          .from(pledges)
          .where(eq(pledges.parishionerId, id))
          .limit(1),
        tx
          .select({ id: donations.id })
          .from(donations)
          .where(eq(donations.parishionerId, id))
          .limit(1),
        tx
          .select({ id: sacramentalRegisters.id })
          .from(sacramentalRegisters)
          .where(eq(sacramentalRegisters.parishionerId, id))
          .limit(1),
      ]);

      if (memRef[0] || pledgeRef[0] || donRef[0] || regRef[0]) {
        throw new HttpError(
          409,
          "Cannot delete parishioner because they are referenced by ministry memberships, donations, pledges, or sacramental registers. Disable the profile instead."
        );
      }

      try {
        await tx.delete(parishioners).where(eq(parishioners.id, id));
      } catch (err) {
        if (extractPgCode(err) === "23503") {
          throw new HttpError(
            409,
            "Cannot delete parishioner because they are referenced by ministry memberships, donations, pledges, or sacramental registers. Disable the profile instead."
          );
        }
        throw err;
      }

      await emitOutboxEvent(tx, {
        entityType: "parishioners",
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
        action: "PARISHIONER_DELETED",
        entityType: "parishioners",
        entityId: id,
        beforeState: { firstName: existing.firstName, lastName: existing.lastName },
        originNode,
      });
    });

    return jsonOk({ deleted: true, id });
  } catch (err) {
    return jsonError(err);
  }
}
