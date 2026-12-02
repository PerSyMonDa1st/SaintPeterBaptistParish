import type { DbTx } from "@/db";
import { notificationOutbox } from "@/db/schema/documents-notifications";
import type { NodeOrigin } from "@/db/schema/common";
import { getEnv } from "@/lib/env";
import { uuidv7 } from "@/lib/ids";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { scheduleNotificationDispatch } from "./schedule";

export interface EnqueueNotificationInput {
  recipient: string | null | undefined;
  templateName: string;
  entityId: string;
  eventVersion: string;
  templateVars: Record<string, unknown>;
  channel?: "EMAIL" | "SMS";
  originNode?: NodeOrigin;
  skipOutbox?: boolean;
}

export async function enqueueNotification(
  tx: DbTx,
  input: EnqueueNotificationInput
): Promise<string | null> {
  const recipient = input.recipient?.trim();
  if (!recipient) return null;

  const channel = input.channel ?? "EMAIL";
  const dedupeKey = `${channel}:${input.templateName}:${input.entityId}:${input.eventVersion}`;
  const id = uuidv7();
  const originNode = input.originNode ?? getEnv().NODE_ORIGIN;
  const createdAt = new Date();

  const inserted = await tx
    .insert(notificationOutbox)
    .values({
      id,
      dedupeKey,
      channel,
      recipient,
      templateName: input.templateName,
      templateVars: input.templateVars,
      status: "PENDING",
      attemptCount: 0,
      originNode,
      createdAt,
    })
    .onConflictDoNothing({ target: notificationOutbox.dedupeKey })
    .returning({ id: notificationOutbox.id });

  if (!inserted[0]) return null;

  await emitOutboxEvent(tx, {
    entityType: "notification_outbox",
    entityId: id,
    operation: "APPEND",
    originNode,
    skipOutbox: input.skipOutbox,
    payload: {
      id,
      dedupeKey,
      channel,
      recipient,
      templateName: input.templateName,
      templateVars: input.templateVars,
      status: "PENDING",
      attemptCount: 0,
      originNode,
      createdAt: createdAt.toISOString(),
    },
  });

  if (channel === "EMAIL") {
    scheduleNotificationDispatch();
  }

  return id;
}
