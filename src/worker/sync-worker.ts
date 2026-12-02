import { getDb } from "@/db";
import { getEnv } from "@/lib/env";
import { runLocalToCloudHttpSync } from "@/lib/sync/engine";

async function startSyncWorker() {
  const env = getEnv();
  if (env.NODE_ORIGIN !== "local") {
    console.warn("[sync-worker] NODE_ORIGIN is not 'local'; exiting.");
    process.exit(0);
  }

  let delayMs = 10_000;
  const maxDelayMs = 120_000;

  const tick = async () => {
    try {
      const summary = await runLocalToCloudHttpSync(getDb());
      delayMs = 10_000;
      if (
        summary.pushedEvents > 0 ||
        summary.pulledEvents > 0 ||
        summary.uploadedBlobs > 0 ||
        summary.downloadedBlobs > 0
      ) {
        console.log("[sync-worker] synced", summary);
      }
    } catch (err) {
      console.error("[sync-worker] sync failed; backing off", err instanceof Error ? err.message : err);
      delayMs = Math.min(maxDelayMs, delayMs * 2);
    }
    setTimeout(() => void tick(), delayMs);
  };

  console.log(`[sync-worker] started for node=${env.NODE_ID} -> ${env.CLOUD_SYNC_BASE_URL}`);
  void tick();
}

if (require.main === module) {
  void startSyncWorker();
}
