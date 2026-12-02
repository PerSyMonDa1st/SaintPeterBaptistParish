import type { DbTx } from "@/db";
import type { NodeOrigin } from "@/db/schema/common";
import { ledgerEntries } from "@/db/schema/finance";
import { getEnv } from "@/lib/env";
import { uuidv7 } from "@/lib/ids";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { toPhtDateString } from "@/lib/time";

export interface PostLedgerInput {
  entryDate?: string;
  entryType: "INCOME" | "EXPENSE" | "VOID_REVERSAL" | "ADJUSTMENT";
  category: string;
  fundId: string;
  paymentChannel: string;
  amountCentavos: number;
  referenceType?: string | null;
  referenceId?: string | null;
  description: string;
  recordedBy: string | null;
  originNode?: NodeOrigin;
}

export async function postLedgerEntry(tx: DbTx, input: PostLedgerInput) {
  const id = uuidv7();
  const originNode = input.originNode ?? getEnv().NODE_ORIGIN;
  const createdAt = new Date();
  const entryDate = input.entryDate ?? toPhtDateString(createdAt);

  const row = {
    id,
    entryDate,
    entryType: input.entryType,
    category: input.category,
    fundId: input.fundId,
    paymentChannel: input.paymentChannel,
    amountCentavos: input.amountCentavos,
    referenceType: input.referenceType ?? null,
    referenceId: input.referenceId ?? null,
    description: input.description,
    recordedBy: input.recordedBy,
    originNode,
    createdAt,
  };

  await tx.insert(ledgerEntries).values(row);

  await emitOutboxEvent(tx, {
    entityType: "ledger_entries",
    entityId: id,
    operation: "APPEND",
    originNode,
    payload: {
      ...row,
      createdAt: createdAt.toISOString(),
    },
  });

  return row;
}
