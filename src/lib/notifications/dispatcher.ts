import { eq } from "drizzle-orm";
import { getDb, getPool } from "@/db";
import { notificationOutbox } from "@/db/schema/documents-notifications";
import { getEnv } from "@/lib/env";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { createEmailProvider, renderEmailTemplate } from "./providers";

const MAX_ATTEMPTS = 5;
export const NOTIFICATION_BACKOFF_BASE_SECONDS = 30;

interface ClaimedNotificationRow {
  id: string;
  recipient: string;
  template_name: string;
  template_vars: Record<string, unknown> | null;
  attempt_count: number;
}

export async function processNotificationOutboxOnce(
  limit = 20
): Promise<{ sent: number; failed: number }> {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const pool = getPool();

  const claimed = await pool.query<ClaimedNotificationRow>(
    `
      UPDATE notification_outbox
      SET status = 'SENDING', claimed_at = now()
      WHERE id IN (
        SELECT id
        FROM notification_outbox
        WHERE channel = 'EMAIL'
          AND attempt_count < $1
          AND (
            (
              status = 'PENDING'
              AND (
                attempt_count = 0
                OR claimed_at IS NULL
                OR claimed_at <= now() - (power(2, LEAST(attempt_count, 5)) * interval '30 seconds')
              )
            )
            OR (status = 'SENDING' AND (claimed_at IS NULL OR claimed_at < now() - interval '5 minutes'))
          )
        ORDER BY created_at ASC
        LIMIT $2
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id, recipient, template_name, template_vars, attempt_count
    `,
    [MAX_ATTEMPTS, safeLimit]
  );

  if (claimed.rows.length === 0) {
    return { sent: 0, failed: 0 };
  }

  const db = getDb();
  const originNode = getEnv().NODE_ORIGIN;
  const provider = createEmailProvider();
  let sent = 0;
  let failed = 0;

  try {
    for (const item of claimed.rows) {
      try {
        const rendered = renderEmailTemplate(item.template_name, item.template_vars ?? {});
        const result = await provider.sendEmail({
          to: item.recipient,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        });

        await db.transaction(async (tx) => {
          const [updated] = await tx
            .update(notificationOutbox)
            .set({
              status: "SENT",
              providerMessageId: result.providerMessageId,
              sentAt: new Date(),
              claimedAt: null,
              lastError: null,
            })
            .where(eq(notificationOutbox.id, item.id))
            .returning();

          if (updated) {
            await emitOutboxEvent(tx, {
              entityType: "notification_outbox",
              entityId: updated.id,
              operation: "STATE_TRANSITION",
              originNode,
              payload: {
                id: updated.id,
                dedupeKey: updated.dedupeKey,
                channel: updated.channel,
                recipient: updated.recipient,
                templateName: updated.templateName,
                templateVars: updated.templateVars,
                status: updated.status,
                attemptCount: updated.attemptCount,
                providerMessageId: updated.providerMessageId,
                lastError: updated.lastError,
                sentAt: updated.sentAt?.toISOString() ?? null,
                originNode: updated.originNode,
                createdAt: updated.createdAt.toISOString(),
              },
            });
          }
        });
        sent++;
      } catch (err) {
        const nextAttempts = Number(item.attempt_count ?? 0) + 1;
        const nextStatus = nextAttempts >= MAX_ATTEMPTS ? "FAILED_PERMANENT" : "PENDING";
        const errorMsg = err instanceof Error ? err.message : String(err);

        await db.transaction(async (tx) => {
          const [updated] = await tx
            .update(notificationOutbox)
            .set({
              attemptCount: nextAttempts,
              status: nextStatus,
              claimedAt: nextStatus === "PENDING" ? new Date() : null,
              lastError: errorMsg,
            })
            .where(eq(notificationOutbox.id, item.id))
            .returning();

          if (updated && nextStatus === "FAILED_PERMANENT") {
            await emitOutboxEvent(tx, {
              entityType: "notification_outbox",
              entityId: updated.id,
              operation: "STATE_TRANSITION",
              originNode,
              payload: {
                id: updated.id,
                dedupeKey: updated.dedupeKey,
                channel: updated.channel,
                recipient: updated.recipient,
                templateName: updated.templateName,
                templateVars: updated.templateVars,
                status: updated.status,
                attemptCount: updated.attemptCount,
                providerMessageId: updated.providerMessageId,
                lastError: updated.lastError,
                sentAt: updated.sentAt?.toISOString() ?? null,
                originNode: updated.originNode,
                createdAt: updated.createdAt.toISOString(),
              },
            });
          }
        });
        failed++;
      }
    }
  } finally {
    provider.close?.();
  }

  return { sent, failed };
}
