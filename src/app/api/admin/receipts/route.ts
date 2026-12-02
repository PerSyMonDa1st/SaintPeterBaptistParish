import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { funds } from "@/db/schema/finance";
import { writeAuditLog } from "@/lib/audit";
import { hasCapability, requireStaffUser } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { postLedgerEntry } from "@/lib/finance/ledger";
import { issueOfficialReceipt } from "@/lib/finance/receipts";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";

const createReceiptSchema = z.object({
  sourceType: z.enum(["SACRAMENT_FEE", "FACILITY_FEE", "MASS_INTENTION", "CERTIFICATE_FEE"]),
  sourceId: z.string().uuid().nullable().optional(),
  fundId: z.string().uuid(),
  payerName: z.string().trim().min(2).max(160),
  amountCentavos: z.number().int().positive(),
  paymentMethod: z.enum(["CASH", "GCASH", "MAYA", "QRPH", "CARD", "BANK_TRANSFER"]),
  description: z.string().trim().max(300).nullable().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffUser(req);
    if (
      !hasCapability(user.role, "giving:walkin") &&
      !hasCapability(user.role, "finance:expenses")
    ) {
      throw new HttpError(403, `Role ${user.role} lacks permission to issue Official Receipts`);
    }

    const body = createReceiptSchema.parse(await req.json());
    const db = getDb();
    const originNode = getEnv().NODE_ORIGIN;

    const fundRows = await db
      .select()
      .from(funds)
      .where(and(eq(funds.id, body.fundId), eq(funds.isActive, true)))
      .limit(1);
    if (!fundRows[0]) throw new HttpError(404, "Selected fund not found or inactive");

    const sourceId = body.sourceId ?? uuidv7();
    const receipt = await db.transaction(async (tx) => {
      const issued = await issueOfficialReceipt(tx, {
        sourceType: body.sourceType,
        sourceId,
        fundId: body.fundId,
        payerName: body.payerName,
        amountCentavos: body.amountCentavos,
        paymentMethod: body.paymentMethod,
        issuedBy: user.id,
        originNode,
      });

      const desc = body.description?.trim()
        ? body.description.trim()
        : `${body.sourceType} receipt ${issued.orNumber} from ${body.payerName}`;

      await postLedgerEntry(tx, {
        entryType: "INCOME",
        category: body.sourceType,
        fundId: body.fundId,
        paymentChannel: body.paymentMethod,
        amountCentavos: body.amountCentavos,
        referenceType: "OFFICIAL_RECEIPT",
        referenceId: issued.id,
        description: desc,
        recordedBy: user.id,
        originNode,
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "STANDALONE_RECEIPT_ISSUED",
        entityType: "official_receipts",
        entityId: issued.id,
        afterState: {
          orNumber: issued.orNumber,
          sourceType: body.sourceType,
          payerName: body.payerName,
          amountCentavos: body.amountCentavos,
        },
        originNode,
      });

      return issued;
    });

    return jsonOk(
      {
        receipt,
        receiptPdfUrl: `/api/admin/receipts/${receipt.id}/pdf`,
      },
      201
    );
  } catch (err) {
    return jsonError(err);
  }
}
