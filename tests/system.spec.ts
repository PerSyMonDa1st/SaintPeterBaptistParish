import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./e2e/fixtures/admin-test";
import {
  QA_PREFIX,
  cleanupQaTestRecords,
  closeTestDbPool,
  makeRunTag,
  seedFailedNotification,
  seedSentNotification,
  seedSyncConflict,
} from "./e2e/helpers/db";
import { getRequiredEnv, loadTestEnv } from "./e2e/helpers/env";

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function assertCleanA11yAndLayout(page: import("@playwright/test").Page, label: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const blocking = results.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
  expect(blocking, `Axe violations on ${label}`).toEqual([]);

  for (const vp of [
    { name: "desktop", width: 1440, height: 900 },
    { name: "mobile", width: 390, height: 844 },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(metrics.scrollWidth, `Overflow on ${label} (${vp.name})`).toBeLessThanOrEqual(metrics.innerWidth);
  }
}

test.describe("Global Auth Guard, Role-Aware Shell, Audit Logs, Sync & Notification Outbox", () => {
  test.afterEach(async () => {
    await cleanupQaTestRecords();
  });

  test.afterAll(async () => {
    await cleanupQaTestRecords();
    await closeTestDbPool();
  });

  test("1. Global Auth Guard — Unauthenticated & forged-cookie /admin/* redirect to /admin/login with safe ?next= return", async ({
    browser,
    baseURL,
  }) => {
    loadTestEnv();
    const email = getRequiredEnv("TEST_ADMIN_EMAIL");
    const password = getRequiredEnv("TEST_ADMIN_PASSWORD");
    const origin = baseURL || "http://localhost:3010";

    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const unauthPage = await ctx.newPage();
    try {
      for (const route of ["/admin/audit", "/admin/sync", "/admin/finance", "/admin/staff"]) {
        await unauthPage.goto(`${origin}${route}`, { waitUntil: "domcontentloaded" });
        await expect(unauthPage).toHaveURL(new RegExp(`/admin/login\\?next=${encodeURIComponent(route)}`));
        await expect(unauthPage.getByRole("heading", { name: /Parish Staff Sign In/i })).toBeVisible();
      }

      // Forged/expired cookie must also be rejected server-side by AdminLayout without exposing admin nav
      await ctx.addCookies([
        {
          name: "spbp_staff_session",
          value: "forged-or-expired-token-12345",
          domain: new URL(origin).hostname,
          path: "/",
        },
      ]);
      await unauthPage.goto(`${origin}/admin/audit`, { waitUntil: "domcontentloaded" });
      await expect(unauthPage).toHaveURL(/\/admin\/login(?:\?next=%2Fadmin%2Faudit)?$/);
      await expect(unauthPage.getByRole("navigation", { name: "Admin navigation" })).toHaveCount(0);

      // Safe ?next=/admin/audit login redirect
      await unauthPage.goto(`${origin}/admin/login?next=%2Fadmin%2Faudit`, { waitUntil: "networkidle" });
      await unauthPage.locator("#email").fill(email);
      await unauthPage.locator("#password").fill(password);
      await Promise.all([
        unauthPage.waitForResponse((r) => r.url().includes("/api/admin/auth/login") && r.request().method() === "POST"),
        unauthPage.getByRole("button", { name: /Sign In/i }).click(),
      ]);
      await expect(unauthPage).toHaveURL(/\/admin\/audit$/);
      await expect(unauthPage.getByRole("heading", { name: /Immutable Audit Trail/i })).toBeVisible();
    } finally {
      await ctx.close();
    }
  });

  test("2. Role-Aware Navigation, Dashboard Scoping & RBAC 403 Guards for MINISTRY_LEAD", async ({
    page,
    browser,
    baseURL,
  }) => {
    const tag = makeRunTag();
    const origin = baseURL || "http://localhost:3010";
    const leadEmail = `qa-test-lead-${tag}@spbp.local`;
    const leadPassword = "QaLeadPass123!";

    const minRes = await page.request.get("/api/admin/registry/ministries");
    expect(minRes.status()).toBe(200);
    const minJson = (await minRes.json()) as { ministries: Array<{ id: string }> };
    expect(minJson.ministries.length).toBeGreaterThan(0);

    const createRes = await page.request.post("/api/admin/staff", {
      data: {
        email: leadEmail,
        fullName: `${QA_PREFIX} Ministry Lead ${tag}`,
        password: leadPassword,
        role: "MINISTRY_LEAD",
        ministryId: minJson.ministries[0].id,
      },
    });
    expect(createRes.status()).toBe(201);

    const leadCtx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const leadPage = await leadCtx.newPage();
    try {
      await leadPage.goto(`${origin}/admin/login`, { waitUntil: "networkidle" });
      await leadPage.locator("#email").fill(leadEmail);
      await leadPage.locator("#password").fill(leadPassword);
      await Promise.all([
        leadPage.waitForResponse((r) => r.url().includes("/api/admin/auth/login") && r.request().method() === "POST"),
        leadPage.getByRole("button", { name: /Sign In/i }).click(),
      ]);
      await expect(leadPage).toHaveURL(/\/admin$/);

      const nav = leadPage.getByRole("navigation", { name: "Admin navigation" });
      await expect(nav.getByRole("link", { name: "Dashboard" })).toBeVisible();
      await expect(nav.getByRole("link", { name: "Facilities & Events" })).toBeVisible();
      await expect(nav.getByRole("link", { name: "Parishioners" })).toBeVisible();

      for (const hiddenLabel of [
        "Giving & Cash OR",
        "Finance & Reports",
        "Sacraments",
        "Staff",
        "Audit Logs",
        "Sync Monitor",
      ]) {
        await expect(nav.getByRole("link", { name: hiddenLabel })).toHaveCount(0);
      }

      await expect(leadPage.getByText("Pending Bank Verifications")).toHaveCount(0);
      await expect(leadPage.getByText("Sacramental Queue")).toHaveCount(0);
      await expect(leadPage.getByText("Unresolved Sync Conflicts")).toHaveCount(0);

      for (const forbiddenUrl of [
        "/api/admin/audit-logs",
        "/api/admin/sync/status",
        "/api/admin/notifications",
      ]) {
        const res = await leadPage.request.get(`${origin}${forbiddenUrl}`);
        expect(res.status(), `Expected 403 for MINISTRY_LEAD on ${forbiddenUrl}`).toBe(403);
      }
    } finally {
      await leadCtx.close();
    }
  });

  test("3. Audit Logs — Filtering, PHT Formatting, Before/After Inspect Modal & 400 Guards", async ({
    page,
    allowApiErrors,
  }) => {
    const tag = makeRunTag();
    const title = `${QA_PREFIX} AuditInspect ${tag}`;

    const blogRes = await page.request.post("/api/admin/blogs", {
      data: {
        title,
        category: "ANNOUNCEMENT",
        excerpt: `${QA_PREFIX} Audit inspect excerpt ${tag}`,
        content: `${QA_PREFIX} Audit inspect body content ${tag}`,
        authorName: `${QA_PREFIX} Author ${tag}`,
        status: "DRAFT",
      },
    });
    expect(blogRes.status()).toBe(201);

    await page.goto("/admin/audit", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: /Immutable Audit Trail/i })).toBeVisible();

    await page.locator("#audit-search").fill(title);
    await page.locator("#audit-entity-type").selectOption("blog_posts");
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/audit-logs") && r.url().includes("blog_posts")),
      page.getByRole("button", { name: "Apply Filters" }).click(),
    ]);

    const row = page.locator("tr", { hasText: "BLOG_POST_CREATED" }).first();
    await expect(row).toBeVisible();
    await expect(row).toContainText("PHT");
    await expect(row).toContainText("—");

    await row.getByRole("button", { name: "Inspect" }).click();
    const dialog = page.getByRole("dialog", { name: /Audit Entry Details/i });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(title);
    await expect(dialog).toContainText("None (created)");

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // 400 UUID & filter validation guards
    allowApiErrors.allow("/api/admin/audit-logs", [400]);
    allowApiErrors.allow("/api/admin/documents/", [400]);
    expect((await page.request.get("/api/admin/audit-logs?originNode=invalid")).status()).toBe(400);
    expect((await page.request.get("/api/admin/audit-logs?fromDate=not-a-date")).status()).toBe(400);
    expect((await page.request.get("/api/admin/audit-logs?limit=999")).status()).toBe(400);
    expect((await page.request.get("/api/admin/documents/not-a-uuid/download")).status()).toBe(400);
  });

  test("4. Sync Conflicts (Snapshot Diff + ConfirmDialog + 409) & Notification Outbox (Filter + Retry ConfirmDialog + 409/400)", async ({
    page,
    allowApiErrors,
  }) => {
    const tag = makeRunTag();
    const conflict = await seedSyncConflict(tag);
    const failedNotif = await seedFailedNotification(tag);
    const sentNotif = await seedSentNotification(tag);

    await page.goto("/admin/sync", { waitUntil: "networkidle" });

    // Inline Snapshot Diff visible before resolving
    const conflictItem = page.locator("li", { hasText: "facility_reservations" }).filter({ hasText: tag });
    await expect(conflictItem).toBeVisible();
    await expect(conflictItem).toContainText("Local Snapshot");
    await expect(conflictItem).toContainText("Remote Snapshot");
    await expect(conflictItem).toContainText(`${QA_PREFIX} local ${tag}`);
    await expect(conflictItem).toContainText(`${QA_PREFIX} remote ${tag}`);

    // Cancel ConfirmDialog keeps conflict unresolved
    await conflictItem.getByRole("button", { name: "Mark Reviewed" }).click();
    const resolveDialog = page.getByRole("dialog", { name: /Mark Sync Conflict/i });
    await expect(resolveDialog).toBeVisible();
    await resolveDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(resolveDialog).toBeHidden();
    await expect(conflictItem).toBeVisible();

    // Confirm marks reviewed and persists across reload
    await conflictItem.getByRole("button", { name: "Mark Reviewed" }).click();
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/sync/conflicts/${conflict.id}/resolve`) && r.request().method() === "POST"
      ),
      resolveDialog.getByRole("button", { name: "Confirm Reviewed" }).click(),
    ]);
    await expect(resolveDialog).toBeHidden();
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByText("No unresolved synchronization conflicts.")).toBeVisible();

    // Double-resolve 409 & invalid UUID 400
    allowApiErrors.allow("/api/admin/sync/conflicts/", [400, 409]);
    expect((await page.request.post(`/api/admin/sync/conflicts/${conflict.id}/resolve`)).status()).toBe(409);
    expect((await page.request.post("/api/admin/sync/conflicts/not-a-uuid/resolve")).status()).toBe(400);

    // Notification Outbox filter & Retry ConfirmDialog
    await page.locator("#notif-status-filter").selectOption("FAILED_PERMANENT");
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/notifications") && r.url().includes("FAILED_PERMANENT")),
      page.getByRole("button", { name: "Filter" }).click(),
    ]);

    const notifRow = page.locator("tr", { hasText: failedNotif.recipient });
    await expect(notifRow).toBeVisible();
    await expect(notifRow).toContainText(failedNotif.lastError);

    // Cancel keeps FAILED_PERMANENT
    await notifRow.getByRole("button", { name: "Retry" }).click();
    const retryDialog = page.getByRole("dialog", { name: /Retry Notification Delivery/i });
    await expect(retryDialog).toBeVisible();
    await retryDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(retryDialog).toBeHidden();
    await expect(notifRow).toContainText(/Failed Permanent/i);

    // Confirm resets to PENDING with 0 attempts across reload
    await notifRow.getByRole("button", { name: "Retry" }).click();
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/notifications/${failedNotif.id}/retry`) && r.request().method() === "POST"
      ),
      retryDialog.getByRole("button", { name: "Confirm Retry" }).click(),
    ]);
    await expect(retryDialog).toBeHidden();

    await page.locator("#notif-status-filter").selectOption("ALL");
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/notifications") && r.request().method() === "GET"),
      page.getByRole("button", { name: "Filter" }).click(),
    ]);
    const retriedRow = page.locator("tr", { hasText: failedNotif.recipient });
    await expect(retriedRow).toContainText(/Pending/i);

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("tr", { hasText: failedNotif.recipient })).toContainText(/Pending/i);

    // 409 retrying SENT & 400 invalid UUID/status
    allowApiErrors.allow("/api/admin/notifications", [400, 409]);
    expect((await page.request.post(`/api/admin/notifications/${sentNotif.id}/retry`)).status()).toBe(409);
    expect((await page.request.post("/api/admin/notifications/not-a-uuid/retry")).status()).toBe(400);
    expect((await page.request.get("/api/admin/notifications?status=BAD_STATUS")).status()).toBe(400);
  });

  test("5. UI Health — WCAG 2.2 AA (base & open modals) and zero overflow at 1440x900 & 390x844 on /admin, /admin/audit, /admin/sync", async ({
    page,
  }) => {
    const tag = makeRunTag();
    await seedSyncConflict(tag);
    await seedFailedNotification(tag);

    await page.goto("/admin", { waitUntil: "networkidle" });
    await assertCleanA11yAndLayout(page, "/admin");

    await page.goto("/admin/audit", { waitUntil: "networkidle" });
    await assertCleanA11yAndLayout(page, "/admin/audit");

    const firstInspect = page.getByRole("button", { name: "Inspect" }).first();
    if ((await firstInspect.count()) > 0) {
      await firstInspect.click();
      await assertCleanA11yAndLayout(page, "/admin/audit (inspect modal)");
      await page.keyboard.press("Escape");
    }

    await page.goto("/admin/sync", { waitUntil: "networkidle" });
    await assertCleanA11yAndLayout(page, "/admin/sync");

    await page.locator("li", { hasText: tag }).getByRole("button", { name: "Mark Reviewed" }).click();
    await assertCleanA11yAndLayout(page, "/admin/sync (resolve modal)");
    await page.keyboard.press("Escape");
  });
});
