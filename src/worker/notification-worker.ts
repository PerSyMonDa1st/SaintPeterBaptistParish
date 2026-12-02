import { and, asc, eq, lt } from "drizzle-orm";
import { getDb } from "@/db";
import { notificationOutbox } from "@/db/schema/documents-notifications";
import { createEmailProvider, renderEmailTemplate } from "@/lib/notifications/providers";

const MAX_ATTEMPTS = 5;

export async function processNotificationOutboxOnce(limit = 20): Promise<{ sent: number; failed: number }> {
  const db = getDb();
  const provider = createEmailProvider();

  const pending = await db
    .select()
    .from(notificationOutbox)
    .where(
      and(
        eq(notificationOutbox.channel, "EMAIL"),
        eq(notificationOutbox.status, "PENDING"),
        lt(notificationOutbox.attemptCount, MAX_ATTEMPTS)
      )
    )
    .orderBy(asc(notificationOutbox.createdAt))
    .limit(limit);

  let sent = 0;
  let failed = 0;

  for (const item of pending) {
    try {
      const rendered = renderEmailTemplate(
        item.templateName,
        (item.templateVars as Record<string, unknown>) ?? {}
      );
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
      const nextAttempts = item.attemptCount + 1;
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

  return { sent, failed };
}

if (require.main === module) {
  console.log("[notification-worker] started");
  const loop = async () => {
    try {
      const res = await processNotificationOutboxOnce();
      if (res.sent > 0 || res.failed > 0) {
        console.log("[notification-worker] cycle", res);
      }
    } catch (err) {
      console.error("[notification-worker] error", err);
    }
    setTimeout(loop, 10_000);
  };
  void loop();
}
