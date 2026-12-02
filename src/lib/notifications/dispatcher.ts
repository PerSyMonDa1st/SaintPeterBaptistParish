import { eq } from "drizzle-orm";
import { getDb, getPool } from "@/db";
import { notificationOutbox } from "@/db/schema/documents-notifications";
import { createEmailProvider, renderEmailTemplate } from "./providers";

const MAX_ATTEMPTS = 5;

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
      SET status = 'SENDING'
      WHERE id IN (
        SELECT id
        FROM notification_outbox
        WHERE channel = 'EMAIL'
          AND status = 'PENDING'
          AND attempt_count < $1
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

        await db
          .update(notificationOutbox)
          .set({
            status: "SENT",
            providerMessageId: result.providerMessageId,
            sentAt: new Date(),
            lastError: null,
          })
          .where(eq(notificationOutbox.id, item.id));
        sent++;
      } catch (err) {
        const nextAttempts = Number(item.attempt_count ?? 0) + 1;
        await db
          .update(notificationOutbox)
          .set({
            attemptCount: nextAttempts,
            status: nextAttempts >= MAX_ATTEMPTS ? "FAILED_PERMANENT" : "PENDING",
            lastError: err instanceof Error ? err.message : String(err),
          })
          .where(eq(notificationOutbox.id, item.id));
        failed++;
      }
    }
  } finally {
    provider.close?.();
  }

  return { sent, failed };
}
