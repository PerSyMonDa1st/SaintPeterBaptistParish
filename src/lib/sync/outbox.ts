import type { DbTx } from "@/db";
import { syncOutbox } from "@/db/schema/sync";
import type { NodeOrigin } from "@/db/schema/common";
import { uuidv7 } from "@/lib/ids";
import { getEnv } from "@/lib/env";

export type OutboxOperation = "UPSERT" | "APPEND" | "STATE_TRANSITION";

export interface EmitOutboxInput {
  entityType: string;
  entityId: string;
  operation: OutboxOperation;
  payload: Record<string, unknown>;
  originNode?: NodeOrigin;
  schemaVersion?: number;
  skipOutbox?: boolean;
}

export async function emitOutboxEvent(tx: DbTx, input: EmitOutboxInput): Promise<void> {
  if (input.skipOutbox) return;
  const originNode = input.originNode ?? getEnv().NODE_ORIGIN;
  await tx.insert(syncOutbox).values({
    eventId: uuidv7(),
    originNode,
    entityType: input.entityType,
    entityId: input.entityId,
    operation: input.operation,
    schemaVersion: input.schemaVersion ?? 1,
    payload: input.payload,
  });
}
