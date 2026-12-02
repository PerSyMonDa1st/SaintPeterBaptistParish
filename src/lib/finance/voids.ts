import { eq } from "drizzle-orm";
import type { DbTx } from "@/db";
import type { NodeOrigin } from "@/db/schema/common";
import { donations, officialReceipts, receiptVoids } from "@/db/schema/finance";
import { writeAuditLog } from "@/lib/audit";
import { getEnv } from "@/lib/env";
import { postLedgerEntry } from "@/lib/finance/ledger";
import { HttpError } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import { emitOutboxEvent } from "@/lib/sync/outbox";

export async function voidOfficialReceipt(
  tx: DbTx,
  input: {
    officialReceiptId: string;
    voidedBy: string;
    actorRole: string;
    reason: string;
    originNode?: NodeOrigin;
  }
) {
  const cleanReason = input.reason.trim();
  if (cleanReason.length < 5) {
    throw new HttpError(400, "Void reason must be at least 5 characters");
  }

  const originNode = input.originNode ?? getEnv().NODE_ORIGIN;
  const rows = await tx
    .select()
    .from(officialReceipts)
    .where(eq(officialReceipts.id, input.officialReceiptId))
    .limit(1);
  const receipt = rows[0];
  if (!receipt) throw new HttpError(404, "Official Receipt not found");
  if (receipt.status === "VOIDED") throw new HttpError(409, "Official Receipt is already voided");

  const voidId = uuidv7();
  const voidedAt = new Date();

  const voidRow = {
    id: voidId,
    officialReceiptId: receipt.id,
    voidedBy: input.voidedBy,
    reason: cleanReason,
    originNode,
    voidedAt,
  };

  await tx.insert(receiptVoids).values(voidRow);
  await tx
    .update(officialReceipts)
    .set({ status: "VOIDED" })
    .where(eq(officialReceipts.id, receipt.id));

  if (receipt.sourceType === "DONATION") {
    await tx
      .update(donations)
      .set({ status: "VOIDED", updatedAt: voidedAt })
      .where(eq(donations.id, receipt.sourceId));
    await emitOutboxEvent(tx, {
      entityType: "donations",
      entityId: receipt.sourceId,
      operation: "STATE_TRANSITION",
      originNode,
      payload: { id: receipt.sourceId, status: "VOIDED", updatedAt: voidedAt.toISOString() },
    });
  }

  await emitOutboxEvent(tx, {
    entityType: "receipt_voids",
    entityId: voidId,
    operation: "APPEND",
    originNode,
    payload: { ...voidRow, voidedAt: voidedAt.toISOString() },
  });

  await postLedgerEntry(tx, {
    entryType: "VOID_REVERSAL",
    category: receipt.sourceType,
    fundId: receipt.fundId,
    paymentChannel: receipt.paymentMethod,
    amountCentavos: -receipt.amountCentavos,
    referenceType: "RECEIPT_VOID",
    referenceId: voidId,
    description: `Void reversal for ${receipt.orNumber}: ${cleanReason}`,
    recordedBy: input.voidedBy,
    originNode,
  });

  await writeAuditLog(tx, {
    actorId: input.voidedBy,
    actorRole: input.actorRole,
    action: "RECEIPT_VOIDED",
    entityType: "official_receipts",
    entityId: receipt.id,
    beforeState: { status: "ISSUED", orNumber: receipt.orNumber },
    afterState: { status: "VOIDED", orNumber: receipt.orNumber },
    reason: cleanReason,
    originNode,
  });

  return voidRow;
}
