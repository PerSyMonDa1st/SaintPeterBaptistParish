import { and, eq } from "drizzle-orm";
import type { DbTx } from "@/db";
import type { NodeOrigin } from "@/db/schema/common";
import { donations, ledgerEntries, officialReceipts, receiptVoids } from "@/db/schema/finance";
import { massIntentions } from "@/db/schema/masses";
import { writeAuditLog } from "@/lib/audit";
import { getEnv } from "@/lib/env";
import { postLedgerEntry } from "@/lib/finance/ledger";
import { HttpError } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import { emitOutboxEvent } from "@/lib/sync/outbox";

function mapFallbackChannel(paymentMethod: string, sourceType: string): string {
  if (sourceType === "DONATION") {
    if (paymentMethod === "CASH") return "WALK_IN_CASH";
    if (paymentMethod === "BANK_TRANSFER") return "MANUAL_BANK_TRANSFER";
  }
  return paymentMethod;
}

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
    .for("update")
    .limit(1);
  const receipt = rows[0];
  if (!receipt) throw new HttpError(404, "Official Receipt not found");
  if (receipt.status === "VOIDED") throw new HttpError(409, "Official Receipt is already voided");

  const originalIncomeRows = await tx
    .select({ paymentChannel: ledgerEntries.paymentChannel })
    .from(ledgerEntries)
    .where(
      and(
        eq(ledgerEntries.referenceType, "OFFICIAL_RECEIPT"),
        eq(ledgerEntries.referenceId, receipt.id),
        eq(ledgerEntries.entryType, "INCOME")
      )
    )
    .limit(1);

  const reversalChannel =
    originalIncomeRows[0]?.paymentChannel ??
    mapFallbackChannel(receipt.paymentMethod, receipt.sourceType);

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

    const linkedIntentions = await tx
      .select()
      .from(massIntentions)
      .where(eq(massIntentions.donationId, receipt.sourceId))
      .for("update");
    for (const intention of linkedIntentions) {
      const nextStatus = intention.status === "OFFERED" ? "OFFERED" : "CANCELLED";
      await tx
        .update(massIntentions)
        .set({
          paymentStatus: "VOIDED",
          status: nextStatus,
          updatedAt: voidedAt,
        })
        .where(eq(massIntentions.id, intention.id));
      await emitOutboxEvent(tx, {
        entityType: "mass_intentions",
        entityId: intention.id,
        operation: "UPSERT",
        originNode,
        payload: {
          ...intention,
          paymentStatus: "VOIDED",
          status: nextStatus,
          updatedAt: voidedAt.toISOString(),
          createdAt: intention.createdAt.toISOString(),
        },
      });
    }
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
    paymentChannel: reversalChannel,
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
