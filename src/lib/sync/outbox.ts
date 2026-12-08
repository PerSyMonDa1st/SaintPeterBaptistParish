import { sql } from "drizzle-orm";
import type { DbTx } from "@/db";
import { syncOutbox, syncTombstones } from "@/db/schema/sync";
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

  if (input.payload._deleted === true) {
    const rawUpdatedAt =
      typeof input.payload.updatedAt === "string" || input.payload.updatedAt instanceof Date
        ? new Date(input.payload.updatedAt)
        : new Date();
    await tx
      .insert(syncTombstones)
      .values({
        entityType: input.entityType,
        entityId: input.entityId,
        deletedAt: Number.isNaN(rawUpdatedAt.getTime()) ? new Date() : rawUpdatedAt,
        originNode,
      })
      .onConflictDoUpdate({
        target: [syncTombstones.entityType, syncTombstones.entityId],
        set: {
          deletedAt: sql`GREATEST(${syncTombstones.deletedAt}, excluded.deleted_at)`,
        },
      });
  }
}
