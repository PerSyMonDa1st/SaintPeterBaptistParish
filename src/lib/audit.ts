import type { DbTx } from "@/db";
import { auditLogs } from "@/db/schema/auth";
import type { NodeOrigin } from "@/db/schema/common";
import { uuidv7 } from "@/lib/ids";
import { getEnv } from "@/lib/env";
import { emitOutboxEvent } from "./sync/outbox";

export interface WriteAuditInput {
  actorId: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
  reason?: string | null;
  originNode?: NodeOrigin;
  skipOutbox?: boolean;
}

export async function writeAuditLog(tx: DbTx, input: WriteAuditInput): Promise<string> {
  const id = uuidv7();
  const originNode = input.originNode ?? getEnv().NODE_ORIGIN;
  const createdAt = new Date();
  await tx.insert(auditLogs).values({
    id,
    actorId: input.actorId,
    actorRole: input.actorRole,
    originNode,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    beforeState: input.beforeState ?? null,
    afterState: input.afterState ?? null,
    reason: input.reason ?? null,
    createdAt,
  });

  await emitOutboxEvent(tx, {
    entityType: "audit_logs",
    entityId: id,
    operation: "APPEND",
    originNode,
    skipOutbox: input.skipOutbox,
    payload: {
      id,
      actorId: input.actorId,
      actorRole: input.actorRole,
      originNode,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      beforeState: input.beforeState ?? null,
      afterState: input.afterState ?? null,
      reason: input.reason ?? null,
      createdAt: createdAt.toISOString(),
    },
  });

  return id;
}
