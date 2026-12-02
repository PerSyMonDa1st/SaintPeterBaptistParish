import { after } from "next/server";
import { processNotificationOutboxOnce } from "./dispatcher";
import { isEmailDeliveryConfigured } from "./providers";

export function scheduleNotificationDispatch(limit = 10): void {
  if (process.env.NODE_ENV === "test" || !isEmailDeliveryConfigured()) {
    return;
  }

  try {
    after(async () => {
      try {
        await processNotificationOutboxOnce(limit);
      } catch (err) {
        console.error("[notifications] instant dispatch error:", err);
      }
    });
  } catch {
    // Outside Next.js request context (CLI scripts, standalone worker, or unit tests)
  }
}
