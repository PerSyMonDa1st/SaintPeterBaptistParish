import { and, eq, sql } from "drizzle-orm";
import type { DbTx } from "@/db";
import type { NodeOrigin } from "@/db/schema/common";
import { documentSequences, officialReceipts } from "@/db/schema/finance";
import { getEnv } from "@/lib/env";
import { uuidv7 } from "@/lib/ids";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { toPhtFiscalYear } from "@/lib/time";
import { createVerificationToken } from "@/lib/verify-token";

export type DocumentSequenceType = "OR" | "CERT";
export type ReceiptSourceType =
  | "DONATION"
  | "MASS_INTENTION"
  | "SACRAMENT_FEE"
  | "FACILITY_FEE"
  | "CERTIFICATE_FEE";
export type ReceiptPaymentMethod = "CASH" | "GCASH" | "MAYA" | "QRPH" | "CARD" | "BANK_TRANSFER";

export function formatDocumentNumber(
  sequenceType: DocumentSequenceType,
  originNode: NodeOrigin,
  fiscalYear: number,
  seqNumber: number
): string {
  const prefix =
    sequenceType === "OR"
      ? originNode === "local"
        ? "LOC"
        : "WEB"
      : originNode === "local"
        ? "CLOC"
        : "CWEB";
  return `${prefix}-${fiscalYear}-${String(seqNumber).padStart(6, "0")}`;
}

/** Allocates a gapless sequential number via row-level FOR UPDATE lock inside the caller transaction. */
export async function allocateDocumentNumber(
  tx: DbTx,
  sequenceType: DocumentSequenceType,
  originNode: NodeOrigin = getEnv().NODE_ORIGIN,
  now: Date = new Date()
): Promise<string> {
  const fiscalYear = toPhtFiscalYear(now);

  await tx
    .insert(documentSequences)
    .values({
      sequenceType,
      originNode,
      fiscalYear,
      lastNumber: 0,
    })
    .onConflictDoNothing();

  const locked = await tx
    .select()
    .from(documentSequences)
    .where(
      and(
        eq(documentSequences.sequenceType, sequenceType),
        eq(documentSequences.originNode, originNode),
        eq(documentSequences.fiscalYear, fiscalYear)
      )
    )
    .for("update");

  const nextNumber = (locked[0]?.lastNumber ?? 0) + 1;
  await tx
    .update(documentSequences)
    .set({ lastNumber: sql`${nextNumber}` })
    .where(
      and(
        eq(documentSequences.sequenceType, sequenceType),
        eq(documentSequences.originNode, originNode),
        eq(documentSequences.fiscalYear, fiscalYear)
      )
    );

  return formatDocumentNumber(sequenceType, originNode, fiscalYear, nextNumber);
}

export interface IssueReceiptInput {
  sourceType: ReceiptSourceType;
  sourceId: string;
  fundId: string;
  payerName: string;
  amountCentavos: number;
  paymentMethod: ReceiptPaymentMethod;
  issuedBy: string | null;
  originNode?: NodeOrigin;
}

export async function issueOfficialReceipt(tx: DbTx, input: IssueReceiptInput) {
  const id = uuidv7();
  const originNode = input.originNode ?? getEnv().NODE_ORIGIN;
  const issuedAt = new Date();
  const orNumber = await allocateDocumentNumber(tx, "OR", originNode, issuedAt);
  const verificationToken = createVerificationToken("OR", id);

  const row = {
    id,
    orNumber,
    originNode,
    verificationToken,
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    fundId: input.fundId,
    payerName: input.payerName,
    amountCentavos: input.amountCentavos,
    paymentMethod: input.paymentMethod,
    issuedBy: input.issuedBy,
    issuedAt,
    status: "ISSUED" as const,
  };

  await tx.insert(officialReceipts).values(row);

  await emitOutboxEvent(tx, {
    entityType: "official_receipts",
    entityId: id,
    operation: "APPEND",
    originNode,
    payload: {
      ...row,
      issuedAt: issuedAt.toISOString(),
    },
  });

  return row;
}
