import { NextRequest } from "next/server";
import { and, desc, eq, getTableColumns } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { funds, massOffertoryCounts } from "@/db/schema/finance";
import { writeAuditLog } from "@/lib/audit";
import { hasCapability, requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { MAX_CENTAVOS } from "@/lib/finance/centavos";
import { computeDenominationsCentavos } from "@/lib/finance/denominations";
import { postLedgerEntry } from "@/lib/finance/ledger";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidCalendarDate } from "@/lib/time-slots";

const offertorySchema = z.object({
  massScheduleId: z.string().uuid().nullable().optional(),
  massDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(isValidCalendarDate, "Invalid calendar date"),
  massTimeLabel: z.string().trim().min(2).max(40),
  fundId: z.string().uuid(),
  denominations: z.record(z.string(), z.number().int().nonnegative()),
  clientTotalCentavos: z.number().int().nonnegative().max(MAX_CENTAVOS).optional(),
  witnessName: z.string().trim().min(2).max(160),
  depositReference: z.string().trim().max(128).nullable().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "offertory:read");
    const rows = await getDb()
      .select({
        ...getTableColumns(massOffertoryCounts),
        fundName: funds.name,
      })
      .from(massOffertoryCounts)
      .leftJoin(funds, eq(massOffertoryCounts.fundId, funds.id))
      .orderBy(desc(massOffertoryCounts.createdAt))
      .limit(100);
    return jsonOk({
      counts: rows,
      canCreate: hasCapability(user.role, "offertory:create"),
      canVoid: hasCapability(user.role, "receipts:void"),
    });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "offertory:create");
    const body = offertorySchema.parse(await req.json());

    let totalCentavos: number;
    try {
      totalCentavos = computeDenominationsCentavos(body.denominations);
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : "Invalid denominations");
    }

    if (totalCentavos <= 0) {
      throw new HttpError(400, "Offertory count total must be greater than PHP 0.00.");
    }

    if (
      body.clientTotalCentavos !== undefined &&
      body.clientTotalCentavos !== totalCentavos
    ) {
      throw new HttpError(
        400,
        `Denomination total mismatch: expected ${totalCentavos} centavos, received ${body.clientTotalCentavos}`
      );
    }

    const db = getDb();
    const fundRows = await db
      .select()
      .from(funds)
      .where(and(eq(funds.id, body.fundId), eq(funds.isActive, true)))
      .limit(1);
    if (!fundRows[0]) throw new HttpError(404, "Selected fund not found or inactive");

    const id = uuidv7();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();
    const row = {
      id,
      massScheduleId: body.massScheduleId ?? null,
      massDate: body.massDate,
      massTimeLabel: body.massTimeLabel,
      fundId: body.fundId,
      denominations: body.denominations,
      totalCentavos,
      countedBy: user.id,
      witnessName: body.witnessName,
      depositReference: body.depositReference?.trim() ? body.depositReference.trim() : null,
      status: "RECORDED",
      originNode,
      createdAt: now,
    };

    await db.transaction(async (tx) => {
      await tx.insert(massOffertoryCounts).values(row);
      await emitOutboxEvent(tx, {
        entityType: "mass_offertory_counts",
        entityId: id,
        operation: "APPEND",
        originNode,
        payload: { ...row, createdAt: now.toISOString() },
      });

      await postLedgerEntry(tx, {
        entryDate: body.massDate,
        entryType: "INCOME",
        category: "OFFERTORY",
        fundId: body.fundId,
        paymentChannel: "MASS_OFFERTORY_CASH",
        amountCentavos: totalCentavos,
        referenceType: "MASS_OFFERTORY",
        referenceId: id,
        description: `Mass Offertory (${body.massDate} ${body.massTimeLabel}) witnessed by ${body.witnessName}`,
        recordedBy: user.id,
        originNode,
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "MASS_OFFERTORY_RECORDED",
        entityType: "mass_offertory_counts",
        entityId: id,
        afterState: { totalCentavos, massDate: body.massDate, witnessName: body.witnessName },
        originNode,
      });
    });

    return jsonOk({ offertoryCount: row }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
