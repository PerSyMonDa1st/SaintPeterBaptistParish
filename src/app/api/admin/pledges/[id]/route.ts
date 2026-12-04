import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { funds, pledges } from "@/db/schema/finance";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { MAX_CENTAVOS } from "@/lib/finance/centavos";
import { extractPgCode, HttpError, jsonError, jsonOk } from "@/lib/http";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidCalendarDate } from "@/lib/time-slots";

const idParamSchema = z.string().uuid("Invalid pledge ID");

const patchPledgeSchema = z.object({
  donorName: z.string().trim().min(1).max(160).optional(),
  donorEmail: z.string().trim().email().max(255).nullable().optional(),
  donorPhone: z.string().trim().max(40).nullable().optional(),
  fundId: z.string().uuid().optional(),
  amountCentavos: z.number().int().positive().max(MAX_CENTAVOS).optional(),
  frequency: z.enum(["WEEKLY", "MONTHLY", "QUARTERLY", "ANNUAL"]).optional(),
  status: z.enum(["ACTIVE", "PAUSED", "COMPLETED", "CANCELLED"]).optional(),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(isValidCalendarDate, "Invalid calendar date")
    .optional(),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(isValidCalendarDate, "Invalid calendar date")
    .nullable()
    .optional(),
});

function parseId(rawId: string): string {
  const parsed = idParamSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new HttpError(400, "Invalid pledge ID");
  }
  return parsed.data;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireStaffCapability(req, "giving:read");
    const { id: rawId } = await context.params;
    const id = parseId(rawId);
    const rows = await getDb().select().from(pledges).where(eq(pledges.id, id)).limit(1);
    if (!rows[0]) throw new HttpError(404, "Pledge not found");
    return jsonOk({ pledge: rows[0] });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "giving:verify_bank");
    const { id: rawId } = await context.params;
    const id = parseId(rawId);
    const body = patchPledgeSchema.parse(await req.json());
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    const updated = await getDb().transaction(async (tx) => {
      const existing = await tx.select().from(pledges).where(eq(pledges.id, id)).limit(1);
      if (!existing[0]) throw new HttpError(404, "Pledge not found");
      const current = existing[0];

      const nextFundId = body.fundId ?? current.fundId;
      if (body.fundId && body.fundId !== current.fundId) {
        const fundRows = await tx
          .select({ id: funds.id })
          .from(funds)
          .where(and(eq(funds.id, body.fundId), eq(funds.isActive, true)))
          .limit(1);
        if (!fundRows[0]) throw new HttpError(404, "Selected fund not found or inactive");
      }

      const nextStartDate = body.startDate ?? current.startDate;
      const nextEndDate = body.endDate !== undefined ? body.endDate : current.endDate;
      if (nextEndDate && nextEndDate < nextStartDate) {
        throw new HttpError(400, "End date cannot be earlier than start date");
      }

      const rows = await tx
        .update(pledges)
        .set({
          donorName: body.donorName ?? current.donorName,
          donorEmail: body.donorEmail !== undefined ? body.donorEmail : current.donorEmail,
          donorPhone: body.donorPhone !== undefined ? body.donorPhone : current.donorPhone,
          fundId: nextFundId,
          amountCentavos: body.amountCentavos ?? current.amountCentavos,
          frequency: body.frequency ?? current.frequency,
          status: body.status ?? current.status,
          startDate: nextStartDate,
          endDate: nextEndDate,
          updatedAt: now,
        })
        .where(eq(pledges.id, id))
        .returning();

      await emitOutboxEvent(tx, {
        entityType: "pledges",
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
        action: "PLEDGE_UPDATED",
        entityType: "pledges",
        entityId: id,
        beforeState: {
          donorName: current.donorName,
          fundId: current.fundId,
          amountCentavos: current.amountCentavos,
          frequency: current.frequency,
          status: current.status,
          startDate: current.startDate,
          endDate: current.endDate,
        },
        afterState: {
          donorName: rows[0].donorName,
          fundId: rows[0].fundId,
          amountCentavos: rows[0].amountCentavos,
          frequency: rows[0].frequency,
          status: rows[0].status,
          startDate: rows[0].startDate,
          endDate: rows[0].endDate,
        },
        originNode,
      });

      return rows[0];
    });

    return jsonOk({ pledge: updated });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "giving:verify_bank");
    const { id: rawId } = await context.params;
    const id = parseId(rawId);
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    await getDb().transaction(async (tx) => {
      const existing = await tx.select().from(pledges).where(eq(pledges.id, id)).limit(1);
      if (!existing[0]) throw new HttpError(404, "Pledge not found");

      try {
        await tx.delete(pledges).where(eq(pledges.id, id));
      } catch (err) {
        if (extractPgCode(err) === "23503") {
          throw new HttpError(
            409,
            "Cannot permanently delete a pledge linked to existing donations; cancel the pledge instead."
          );
        }
        throw err;
      }

      await emitOutboxEvent(tx, {
        entityType: "pledges",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: { id, _deleted: true, updatedAt: now.toISOString() },
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "PLEDGE_DELETED",
        entityType: "pledges",
        entityId: id,
        beforeState: {
          trackingCode: existing[0].trackingCode,
          donorName: existing[0].donorName,
          amountCentavos: existing[0].amountCentavos,
          status: existing[0].status,
        },
        afterState: null,
        originNode,
      });
    });

    return jsonOk({ ok: true, deletedId: id });
  } catch (err) {
    return jsonError(err);
  }
}
