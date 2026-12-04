import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { funds } from "@/db/schema/finance";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { emitOutboxEvent } from "@/lib/sync/outbox";

const idParamSchema = z.string().uuid("Invalid fund ID");

const patchFundByIdSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().max(500).nullable().optional(),
  goalCentavos: z.number().int().positive().nullable().optional(),
  isPublicGivingEnabled: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

function parseId(rawId: string): string {
  const parsed = idParamSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new HttpError(400, "Invalid fund ID");
  }
  return parsed.data;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireStaffCapability(req, "funds:read");
    const { id: rawId } = await context.params;
    const id = parseId(rawId);
    const rows = await getDb().select().from(funds).where(eq(funds.id, id)).limit(1);
    if (!rows[0]) throw new HttpError(404, "Fund not found");
    return jsonOk({ fund: rows[0] });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "funds:manage");
    const { id: rawId } = await context.params;
    const id = parseId(rawId);
    const body = patchFundByIdSchema.parse(await req.json());
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    const updated = await getDb().transaction(async (tx) => {
      const existing = await tx.select().from(funds).where(eq(funds.id, id)).limit(1);
      if (!existing[0]) throw new HttpError(404, "Fund not found");

      const nextValues = {
        name: body.name ?? existing[0].name,
        description: body.description !== undefined ? body.description : existing[0].description,
        goalCentavos: body.goalCentavos !== undefined ? body.goalCentavos : existing[0].goalCentavos,
        isPublicGivingEnabled: body.isPublicGivingEnabled ?? existing[0].isPublicGivingEnabled,
        isActive: body.isActive ?? existing[0].isActive,
        updatedAt: now,
      };

      const rows = await tx.update(funds).set(nextValues).where(eq(funds.id, id)).returning();

      await emitOutboxEvent(tx, {
        entityType: "funds",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: { ...rows[0], updatedAt: now.toISOString() },
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "FUND_UPDATED",
        entityType: "funds",
        entityId: id,
        beforeState: existing[0],
        afterState: rows[0],
        originNode,
      });

      return rows[0];
    });

    return jsonOk({ fund: updated });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "funds:manage");
    const { id: rawId } = await context.params;
    const id = parseId(rawId);
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    await getDb().transaction(async (tx) => {
      const existing = await tx.select().from(funds).where(eq(funds.id, id)).limit(1);
      if (!existing[0]) throw new HttpError(404, "Fund not found");

      try {
        await tx.delete(funds).where(eq(funds.id, id));
      } catch (err) {
        const pgCode =
          typeof err === "object" && err !== null && "code" in err
            ? String((err as { code?: unknown }).code)
            : undefined;
        if (pgCode === "23503") {
          throw new HttpError(
            409,
            "Cannot permanently delete a fund linked to existing donations, pledges, receipts, or ledger entries; deactivate the fund instead."
          );
        }
        throw err;
      }

      await emitOutboxEvent(tx, {
        entityType: "funds",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: { ...existing[0], isActive: false, updatedAt: now.toISOString() },
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "FUND_DELETED",
        entityType: "funds",
        entityId: id,
        beforeState: existing[0],
        afterState: null,
        originNode,
      });
    });

    return jsonOk({ ok: true, deletedId: id });
  } catch (err) {
    return jsonError(err);
  }
}
