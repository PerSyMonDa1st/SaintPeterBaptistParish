import { processNotificationOutboxOnce } from "@/lib/notifications/dispatcher";

export { processNotificationOutboxOnce };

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
