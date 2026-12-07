import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./fixtures/admin-test";

const AUTHENTICATED_ADMIN_ROUTES = [
  "/admin",
  "/admin/giving",
  "/admin/offertory",
  "/admin/finance",
  "/admin/sacraments",
  "/admin/sacraments/registers",
  "/admin/masses",
  "/admin/livestreams",
  "/admin/blogs",
  "/admin/facilities",
  "/admin/registry",
  "/admin/priests",
  "/admin/staff",
  "/admin/audit",
  "/admin/sync",
] as const;

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
] as const;

async function assertNoBlockingA11yViolations(
  page: import("@playwright/test").Page,
  route: string
): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const blocking = results.violations.filter(
    (v) => v.impact === "critical" || v.impact === "serious"
  );

  const summary = blocking
    .map(
      (v) =>
        `[${v.impact?.toUpperCase()}] ${v.id}: ${v.help} (${v.nodes
          .slice(0, 3)
          .map((n) => n.target.join(" "))
          .join("; ")})`
    )
    .join("\n");

  expect(
    blocking,
    `Axe-core found ${blocking.length} critical/serious violation(s) on ${route}:\n${summary}`
  ).toEqual([]);
}

async function assertNoHorizontalOverflow(
  page: import("@playwright/test").Page,
  route: string,
  viewportName: string
): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));

  expect(
    metrics.scrollWidth,
    `Horizontal overflow on ${route} at ${viewportName}: scrollWidth (${metrics.scrollWidth}) > innerWidth (${metrics.innerWidth})`
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

test.describe("Admin UI Health — Authenticated Routes", () => {
  for (const route of AUTHENTICATED_ADMIN_ROUTES) {
    test(`A11y (WCAG 2.2 AA) — ${route}`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(route, { waitUntil: "networkidle" });
      await assertNoBlockingA11yViolations(page, route);
    });

    for (const vp of VIEWPORTS) {
      test(`Layout overflow (${vp.name} ${vp.width}x${vp.height}) — ${route}`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.goto(route, { waitUntil: "networkidle" });
        await assertNoHorizontalOverflow(page, route, vp.name);
      });
    }
  }

  test("Workspace section pills filter sections, update ?view=, and pass WCAG 2.2 AA — /admin/giving", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/admin/giving", { waitUntil: "networkidle" });

    await expect(
      page.getByRole("heading", { name: "Walk-In Cash Donation & Instant Official Receipt" })
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Recurring Pledges" })).toBeVisible();

    await page.getByRole("button", { name: /Recurring Pledges/i }).click();
    await expect(page).toHaveURL(/\?view=pledges$/);
    await expect(page.getByRole("heading", { name: "Recurring Pledges" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Walk-In Cash Donation & Instant Official Receipt" })
    ).toHaveCount(0);
    await assertNoBlockingA11yViolations(page, "/admin/giving?view=pledges");

    await page.getByRole("button", { name: "All Sections" }).click();
    await expect(page).toHaveURL(/\/admin\/giving$/);
    await expect(
      page.getByRole("heading", { name: "Walk-In Cash Donation & Instant Official Receipt" })
    ).toBeVisible();
  });
});

test.describe("Admin UI Health — Unauthenticated Login Route", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("A11y (WCAG 2.2 AA) — /admin/login", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/admin/login", { waitUntil: "networkidle" });
    await assertNoBlockingA11yViolations(page, "/admin/login");
  });

  for (const vp of VIEWPORTS) {
    test(`Layout overflow (${vp.name} ${vp.width}x${vp.height}) — /admin/login`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/admin/login", { waitUntil: "networkidle" });
      await assertNoHorizontalOverflow(page, "/admin/login", vp.name);
    });
  }
});
