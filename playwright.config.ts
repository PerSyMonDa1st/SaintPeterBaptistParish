import { defineConfig, devices } from "@playwright/test";
import { loadTestEnv } from "./tests/e2e/helpers/env";

loadTestEnv();

export default defineConfig({
  testDir: "./tests",
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: process.env.E2E_CLOUD_URL || "http://localhost:3010",
    trace: "on-first-retry",
    reducedMotion: "reduce",
  },
  webServer: {
    command: "node scripts/run-with-env.mjs cloud -- npx next start -p 3010",
    url: "http://localhost:3010/admin/login",
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: "chromium",
      testMatch: /e2e\/(?:parish-platform|i18n)\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "admin-chromium",
      testMatch: /(?:e2e\/admin-.*|staff|giving|sacraments|facilities|masses|livestreams|blogs|offertory|finance|registry|system)\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "playwright/.auth/admin.json",
      },
    },
  ],
});
