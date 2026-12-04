import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { families, parishioners } from "@/db/schema/facilities-registry";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidUuid } from "@/lib/time-slots";
import "@/lib/facilities/sync-applier";

const patchFamilySchema = z
  .object({
    familyName: z.string().trim().min(2).max(160).optional(),
    address: z.string().trim().max(500).nullable().optional(),
    barangayZone: z.string().trim().max(80).nullable().optional(),
    primaryPhone: z.string().trim().max(40).nullable().optional(),
    primaryEmail: z.union([z.string().trim().max(255).email(), z.literal(""), z.null()]).optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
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
    await requireStaffCapability(req, "registry:read");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid family ID");
    }

    const rows = await getDb().select().from(families).where(eq(families.id, id)).limit(1);
    if (!rows[0]) throw new HttpError(404, "Family not found");
    return jsonOk({ family: rows[0] });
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
      throw new HttpError(400, "Invalid family ID");
    }
    const body = patchFamilySchema.parse(await req.json());
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    const updated = await getDb().transaction(async (tx) => {
      const existingRows = await tx.select().from(families).where(eq(families.id, id)).limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Family not found");

      const rows = await tx
        .update(families)
        .set({
          familyName: body.familyName ?? existing.familyName,
          address: normalizeOpt(body.address, existing.address),
          barangayZone: normalizeOpt(body.barangayZone, existing.barangayZone),
          primaryPhone: normalizeOpt(body.primaryPhone, existing.primaryPhone),
          primaryEmail: normalizeOpt(body.primaryEmail, existing.primaryEmail),
          notes: normalizeOpt(body.notes, existing.notes),
          updatedAt: now,
        })
        .where(eq(families.id, id))
        .returning();

      await emitOutboxEvent(tx, {
        entityType: "families",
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
        actorId: user.id,
        actorRole: user.role,
        action: "FAMILY_UPDATED",
        entityType: "families",
        entityId: id,
        beforeState: { familyName: existing.familyName, barangayZone: existing.barangayZone },
        afterState: { familyName: rows[0].familyName, barangayZone: rows[0].barangayZone },
        originNode,
      });

      return rows[0];
    });

    return jsonOk({ family: updated });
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
      throw new HttpError(400, "Invalid family ID");
    }
    const originNode = getEnv().NODE_ORIGIN;

    await getDb().transaction(async (tx) => {
      const existingRows = await tx.select().from(families).where(eq(families.id, id)).limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Family not found");

      const memberRef = await tx
        .select({ id: parishioners.id })
        .from(parishioners)
        .where(eq(parishioners.familyId, id))
        .limit(1);
      if (memberRef[0]) {
        throw new HttpError(
          409,
          "Cannot delete family because parishioner members are linked to it. Reassign or remove linked members first."
        );
      }

      await tx.delete(families).where(eq(families.id, id));

      await emitOutboxEvent(tx, {
        entityType: "families",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: { id, _deleted: true, updatedAt: new Date().toISOString() },
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "FAMILY_DELETED",
        entityType: "families",
        entityId: id,
        beforeState: { familyName: existing.familyName },
        originNode,
      });
    });

    return jsonOk({ deleted: true, id });
  } catch (err) {
    return jsonError(err);
  }
}
