import { NextRequest } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { massOffertoryCounts } from "@/db/schema/finance";
import { writeAuditLog } from "@/lib/audit";
import { hasCapability, requireStaffCapability, requireStaffUser } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { postLedgerEntry } from "@/lib/finance/ledger";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidUuid } from "@/lib/time-slots";

const patchOffertorySchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("DEPOSITED"),
    depositReference: z.string().trim().min(2).max(128),
  }),
  z.object({
    status: z.literal("VOIDED"),
    reason: z.string().trim().min(5).max(500),
  }),
]);

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireStaffCapability(req, "offertory:read");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid offertory count ID");
    }

    const rows = await getDb()
      .select()
      .from(massOffertoryCounts)
      .where(eq(massOffertoryCounts.id, id))
      .limit(1);
    if (!rows[0]) throw new HttpError(404, "Offertory count not found");
    return jsonOk({ count: rows[0] });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffUser(req);
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid offertory count ID");
    }
    const body = patchOffertorySchema.parse(await req.json());
    const originNode = getEnv().NODE_ORIGIN;

    if (body.status === "DEPOSITED") {
      if (
        !hasCapability(user.role, "offertory:create") &&
        !hasCapability(user.role, "finance:expenses")
      ) {
        throw new HttpError(403, `Role ${user.role} lacks permission to mark offertory deposited`);
      }
    } else if (!hasCapability(user.role, "receipts:void")) {
      throw new HttpError(403, `Role ${user.role} lacks required capability: receipts:void`);
    }

    const updated = await getDb().transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(massOffertoryCounts)
        .where(eq(massOffertoryCounts.id, id))
        .for("update")
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Offertory count not found");

      if (body.status === "DEPOSITED") {
        if (existing.status !== "RECORDED") {
          throw new HttpError(409, "Only RECORDED offertory counts can be marked DEPOSITED");
        }
        const rows = await tx
          .update(massOffertoryCounts)
          .set({
            status: "DEPOSITED",
            depositReference: body.depositReference,
          })
          .where(and(eq(massOffertoryCounts.id, id), eq(massOffertoryCounts.status, "RECORDED")))
          .returning();
        if (!rows[0]) {
          throw new HttpError(409, "Offertory count status changed concurrently");
        }

        await emitOutboxEvent(tx, {
          entityType: "mass_offertory_counts",
          entityId: id,
          operation: "STATE_TRANSITION",
          originNode,
          payload: {
            ...rows[0],
            createdAt: rows[0].createdAt.toISOString(),
          },
        });

        await writeAuditLog(tx, {
          actorId: user.id,
          actorRole: user.role,
          action: "MASS_OFFERTORY_DEPOSITED",
          entityType: "mass_offertory_counts",
          entityId: id,
          beforeState: { status: existing.status, depositReference: existing.depositReference },
          afterState: { status: "DEPOSITED", depositReference: body.depositReference },
          originNode,
        });

        return rows[0];
      }

      if (existing.status === "VOIDED") {
        throw new HttpError(409, "Offertory count is already voided");
      }

      const rows = await tx
        .update(massOffertoryCounts)
        .set({ status: "VOIDED" })
        .where(and(eq(massOffertoryCounts.id, id), ne(massOffertoryCounts.status, "VOIDED")))
        .returning();
      if (!rows[0]) {
        throw new HttpError(409, "Offertory count is already voided");
      }

      await emitOutboxEvent(tx, {
        entityType: "mass_offertory_counts",
        entityId: id,
        operation: "STATE_TRANSITION",
        originNode,
        payload: {
          ...rows[0],
          createdAt: rows[0].createdAt.toISOString(),
        },
      });

      await postLedgerEntry(tx, {
        entryType: "VOID_REVERSAL",
        category: "OFFERTORY",
        fundId: existing.fundId,
        paymentChannel: "MASS_OFFERTORY_CASH",
        amountCentavos: -existing.totalCentavos,
        referenceType: "MASS_OFFERTORY_VOID",
        referenceId: existing.id,
        description: `Void reversal for Mass Offertory (${existing.massDate} ${existing.massTimeLabel}): ${body.reason}`,
        recordedBy: user.id,
        originNode,
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "MASS_OFFERTORY_VOIDED",
        entityType: "mass_offertory_counts",
        entityId: id,
        beforeState: { status: existing.status, totalCentavos: existing.totalCentavos },
        afterState: { status: "VOIDED" },
        reason: body.reason,
        originNode,
      });

      return rows[0];
    });

    return jsonOk({ count: updated });
  } catch (err) {
    return jsonError(err);
  }
}
