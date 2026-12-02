import fs from "node:fs";
import path from "node:path";
import { expect, test as setup } from "@playwright/test";
import { getRequiredEnv, loadTestEnv } from "./e2e/helpers/env";

const AUTH_FILE = path.join(process.cwd(), "playwright/.auth/admin.json");

setup("authenticate parish staff admin", async ({ page }) => {
  loadTestEnv();
  fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true });

  const email = getRequiredEnv("TEST_ADMIN_EMAIL");
  const password = getRequiredEnv("TEST_ADMIN_PASSWORD");

  await page.goto("/admin/login", { waitUntil: "networkidle" });
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/admin/auth/login") && r.request().method() === "POST"),
    page.getByRole("button", { name: /Sign In/i }).click(),
  ]);

  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByText("Parish Staff Desk")).toBeVisible();

  // Auth uses httpOnly cookie `spbp_staff_session` (not IndexedDB).
  await page.context().storageState({ path: AUTH_FILE });
});
