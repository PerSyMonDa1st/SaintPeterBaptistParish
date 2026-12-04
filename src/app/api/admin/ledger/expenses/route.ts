import { NextRequest } from "next/server";
import { and, desc, eq, getTableColumns, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { funds, ledgerEntries, officialReceipts } from "@/db/schema/finance";
import { writeAuditLog } from "@/lib/audit";
import { hasCapability, requireStaffCapability, requireStaffUser } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { MAX_CENTAVOS } from "@/lib/finance/centavos";
import { postLedgerEntry } from "@/lib/finance/ledger";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { toPhtDateString } from "@/lib/time";
import { isValidCalendarDate } from "@/lib/time-slots";

const expenseSchema = z.object({
  entryDate: z
    .string()
    .refine(isValidCalendarDate, "Invalid calendar date (YYYY-MM-DD)")
    .optional(),
  category: z.string().trim().min(2).max(48),
  fundId: z.string().uuid(),
  paymentChannel: z.enum(["CASH_DISBURSEMENT", "BANK_DISBURSEMENT"]),
  amountCentavos: z.number().int().positive().max(MAX_CENTAVOS),
  description: z.string().trim().min(3).max(500),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireStaffUser(req);
    if (
      !hasCapability(user.role, "finance:reports") &&
      !hasCapability(user.role, "finance:expenses")
    ) {
      throw new HttpError(403, `Role ${user.role} lacks required capability: finance:reports`);
    }
    const db = getDb();
    const [entryRows, receiptRows] = await Promise.all([
      db
        .select({
          ...getTableColumns(ledgerEntries),
          fundName: funds.name,
        })
        .from(ledgerEntries)
        .leftJoin(funds, eq(ledgerEntries.fundId, funds.id))
        .orderBy(desc(ledgerEntries.createdAt))
        .limit(100),
      db
        .select({
          ...getTableColumns(officialReceipts),
          fundName: funds.name,
        })
        .from(officialReceipts)
        .leftJoin(funds, eq(officialReceipts.fundId, funds.id))
        .orderBy(desc(officialReceipts.issuedAt))
        .limit(100),
    ]);

    const entryIds = entryRows.map((e) => e.id);
    const reversalRows =
      entryIds.length > 0
        ? await db
            .select({ referenceId: ledgerEntries.referenceId })
            .from(ledgerEntries)
            .where(
              and(
                eq(ledgerEntries.referenceType, "LEDGER_REVERSAL"),
                inArray(ledgerEntries.referenceId, entryIds)
              )
            )
        : [];

    const reversedIds = new Set(
      reversalRows.map((r) => r.referenceId).filter((v): v is string => typeof v === "string")
    );

    return jsonOk({
      entries: entryRows.map((e) => ({
        ...e,
        isReversed: reversedIds.has(e.id),
      })),
      receipts: receiptRows,
      canRecordExpense: hasCapability(user.role, "finance:expenses"),
      canIssueReceipt:
        hasCapability(user.role, "giving:walkin") || hasCapability(user.role, "finance:expenses"),
      canVoidReceipt: hasCapability(user.role, "receipts:void"),
    });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "finance:expenses");
    const body = expenseSchema.parse(await req.json());
    const db = getDb();
    const originNode = getEnv().NODE_ORIGIN;

    const fundRows = await db
      .select()
      .from(funds)
      .where(and(eq(funds.id, body.fundId), eq(funds.isActive, true)))
      .limit(1);
    if (!fundRows[0]) throw new HttpError(404, "Selected fund not found or inactive");

    const entry = await db.transaction(async (tx) => {
      const row = await postLedgerEntry(tx, {
        entryDate: body.entryDate ?? toPhtDateString(),
        entryType: "EXPENSE",
        category: body.category,
        fundId: body.fundId,
        paymentChannel: body.paymentChannel,
        amountCentavos: -body.amountCentavos,
        referenceType: "EXPENSE_VOUCHER",
        referenceId: null,
        description: body.description,
        recordedBy: user.id,
        originNode,
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "EXPENSE_RECORDED",
        entityType: "ledger_entries",
        entityId: row.id,
        afterState: { amountCentavos: -body.amountCentavos, category: body.category },
        originNode,
      });

      return row;
    });

    return jsonOk({ entry }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
