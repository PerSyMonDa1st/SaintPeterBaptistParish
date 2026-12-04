import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { funds, ledgerEntries } from "@/db/schema/finance";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { MAX_CENTAVOS } from "@/lib/finance/centavos";
import { postLedgerEntry } from "@/lib/finance/ledger";
import { extractPgCode, HttpError, jsonError, jsonOk } from "@/lib/http";
import { toPhtDateString } from "@/lib/time";
import { isValidCalendarDate } from "@/lib/time-slots";

const adjustmentSchema = z.union([
  z.object({
    reverseEntryId: z.string().uuid(),
    reason: z.string().trim().min(5).max(500),
  }),
  z.object({
    entryDate: z
      .string()
      .refine(isValidCalendarDate, "Invalid calendar date (YYYY-MM-DD)")
      .optional(),
    fundId: z.string().uuid(),
    category: z.string().trim().min(2).max(48),
    paymentChannel: z.enum(["CASH", "CASH_DISBURSEMENT", "BANK_DISBURSEMENT", "BANK_TRANSFER"]),
    amountCentavos: z
      .number()
      .int()
      .min(-MAX_CENTAVOS)
      .max(MAX_CENTAVOS)
      .refine((v) => v !== 0, "Adjustment amount must be non-zero"),
    description: z.string().trim().min(5).max(500),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "finance:expenses");
    const body = adjustmentSchema.parse(await req.json());
    const db = getDb();
    const originNode = getEnv().NODE_ORIGIN;

    if ("reverseEntryId" in body) {
      let entry;
      try {
        entry = await db.transaction(async (tx) => {
          const targetRows = await tx
            .select()
            .from(ledgerEntries)
            .where(eq(ledgerEntries.id, body.reverseEntryId))
            .for("update")
            .limit(1);
          const target = targetRows[0];
          if (!target) throw new HttpError(404, "Target ledger entry not found");
          if (target.entryType !== "EXPENSE") {
            throw new HttpError(400, "Only EXPENSE ledger entries can be reversed here");
          }

          const existingReversal = await tx
            .select({ id: ledgerEntries.id })
            .from(ledgerEntries)
            .where(
              and(
                eq(ledgerEntries.referenceType, "LEDGER_REVERSAL"),
                eq(ledgerEntries.referenceId, target.id)
              )
            )
            .limit(1);
          if (existingReversal[0]) {
            throw new HttpError(409, "This expense entry has already been reversed");
          }

          const reversalRow = await postLedgerEntry(tx, {
            entryDate: toPhtDateString(),
            entryType: "ADJUSTMENT",
            category: target.category,
            fundId: target.fundId,
            paymentChannel: target.paymentChannel,
            amountCentavos: Math.abs(target.amountCentavos),
            referenceType: "LEDGER_REVERSAL",
            referenceId: target.id,
            description: `Reversal of expense (${target.category}): ${body.reason}`,
            recordedBy: user.id,
            originNode,
          });

          await writeAuditLog(tx, {
            actorId: user.id,
            actorRole: user.role,
            action: "LEDGER_EXPENSE_REVERSED",
            entityType: "ledger_entries",
            entityId: reversalRow.id,
            beforeState: { reversedEntryId: target.id, originalAmountCentavos: target.amountCentavos },
            afterState: { reversalEntryId: reversalRow.id, amountCentavos: reversalRow.amountCentavos },
            reason: body.reason,
            originNode,
          });

          return reversalRow;
        });
      } catch (err) {
        if (extractPgCode(err) === "23505") {
          throw new HttpError(409, "This expense entry has already been reversed");
        }
        throw err;
      }

      return jsonOk({ entry }, 201);
    }

    const fundRows = await db
      .select()
      .from(funds)
      .where(and(eq(funds.id, body.fundId), eq(funds.isActive, true)))
      .limit(1);
    if (!fundRows[0]) throw new HttpError(404, "Selected fund not found or inactive");

    const entry = await db.transaction(async (tx) => {
      const row = await postLedgerEntry(tx, {
        entryDate: body.entryDate ?? toPhtDateString(),
        entryType: "ADJUSTMENT",
        category: body.category,
        fundId: body.fundId,
        paymentChannel: body.paymentChannel,
        amountCentavos: body.amountCentavos,
        referenceType: "MANUAL_ADJUSTMENT",
        referenceId: null,
        description: body.description,
        recordedBy: user.id,
        originNode,
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "LEDGER_ADJUSTMENT_RECORDED",
        entityType: "ledger_entries",
        entityId: row.id,
        afterState: {
          amountCentavos: body.amountCentavos,
          category: body.category,
          fundId: body.fundId,
        },
        originNode,
      });

      return row;
    });

    return jsonOk({ entry }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
