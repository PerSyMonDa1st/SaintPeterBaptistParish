import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./e2e/fixtures/admin-test";
import { QA_PREFIX, cleanupQaTestRecords, closeTestDbPool, makeRunTag } from "./e2e/helpers/db";

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function assertNoBlockingA11y(page: import("@playwright/test").Page, label: string) {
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
  expect(blocking, `Axe-core violations (${label}):\n${summary}`).toEqual([]);
}

test.describe("Mass Offertory Counts (/admin/offertory) — Full Lifecycle, Deposit & Void Modals", () => {
  test.afterEach(async () => {
    await cleanupQaTestRecords();
  });

  test.afterAll(async () => {
    await cleanupQaTestRecords();
    await closeTestDbPool();
  });

  test("1. Mass Offertory — 13-Denom Create (coins incl. 0.01/0.05/0.10), Mark Deposited Modal, Void Modal & 409 Double-Void Guard", async ({
    page,
    allowApiErrors,
  }) => {
    const tag = makeRunTag();
    const massLabel = `${QA_PREFIX} 10AM Mass ${tag}`;
    const witness = `${QA_PREFIX} Witness ${tag}`;

    await page.goto("/admin/offertory", { waitUntil: "networkidle" });
    await expect(page.locator("#off-fund option")).not.toHaveCount(0);

    await page.getByPlaceholder("Mass label").fill(massLabel);
    await page.getByPlaceholder("Second Counter / Witness").fill(witness);

    const fillDenom = async (label: string, val: string) => {
      await page
        .locator("label")
        .filter({ has: page.locator("span", { hasText: new RegExp(`^PHP ${label.replace(".", "\\.")}$`) }) })
        .locator("input")
        .fill(val);
    };

    // 1*500 + 2*100 + 1*0.10 + 1*0.05 + 1*0.01 = 700.16
    await fillDenom("500", "1");
    await fillDenom("100", "2");
    await fillDenom("0.10", "1");
    await fillDenom("0.05", "1");
    await fillDenom("0.01", "1");

    const [createRes] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/offertory-counts") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Post Offertory Count" }).click(),
    ]);
    expect(createRes.status()).toBe(201);
    const createdId = ((await createRes.json()) as { offertoryCount: { id: string } }).offertoryCount.id;
    await expect(page.getByRole("main").getByText(/Recorded PHP 700\.16 to financial ledger\./i)).toBeVisible();

    await page.reload({ waitUntil: "networkidle" });
    const item = page.locator("li", { hasText: massLabel });
    await expect(item).toBeVisible();
    await expect(item).toContainText("PHP 700.16");
    await expect(item).toContainText(/Recorded/i);

    // Mark Deposited via Modal -> Reload
    await item.getByRole("button", { name: "Mark Deposited" }).click();
    const depositDialog = page.getByRole("dialog", { name: "Mark Offertory Deposited" });
    await expect(depositDialog).toBeVisible();
    await depositDialog.locator("#deposit-ref-input").fill(`QA-DEP-${tag}`);

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/offertory-counts/${createdId}`) && r.request().method() === "PATCH"
      ),
      depositDialog.getByRole("button", { name: "Confirm Deposit" }).click(),
    ]);
    await expect(depositDialog).toBeHidden();

    await page.reload({ waitUntil: "networkidle" });
    const depositedItem = page.locator("li", { hasText: massLabel });
    await expect(depositedItem).toContainText(/Deposited/i);
    await expect(depositedItem).toContainText(`QA-DEP-${tag}`);

    // Deposited count cannot be deposited a second time (409)
    allowApiErrors.allow(`/api/admin/offertory-counts/${createdId}`, [409]);
    expect(
      (
        await page.request.patch(`/api/admin/offertory-counts/${createdId}`, {
          data: { status: "DEPOSITED", depositReference: "DUP-REF" },
        })
      ).status()
    ).toBe(409);

    // Void via Modal -> Reload -> Assert VOIDED and double-void 409
    await depositedItem.getByRole("button", { name: "Void" }).click();
    const voidDialog = page.getByRole("dialog", { name: "Void Offertory Count" });
    await expect(voidDialog).toBeVisible();
    await voidDialog.locator("#void-off-reason").fill(`${QA_PREFIX} Recount correction ${tag}`);

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/offertory-counts/${createdId}`) && r.request().method() === "PATCH"
      ),
      voidDialog.getByRole("button", { name: "Confirm Void" }).click(),
    ]);
    await expect(voidDialog).toBeHidden();

    await page.reload({ waitUntil: "networkidle" });
    const voidedItem = page.locator("li", { hasText: massLabel });
    await expect(voidedItem).toContainText(/Voided/i);
    await expect(voidedItem.getByRole("button", { name: "Void" })).toHaveCount(0);

    expect(
      (
        await page.request.patch(`/api/admin/offertory-counts/${createdId}`, {
          data: { status: "VOIDED", reason: `${QA_PREFIX} Second void attempt` },
        })
      ).status()
    ).toBe(409);
  });

  test("2. Validation 400 Guards & UI Health — WCAG 2.2 AA and zero overflow at 1440x900 & 390x844", async ({
    page,
    allowApiErrors,
  }) => {
    allowApiErrors.allow("/api/admin/offertory-counts/", [400]);
    expect((await page.request.get("/api/admin/offertory-counts/not-a-uuid")).status()).toBe(400);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/admin/offertory", { waitUntil: "networkidle" });
    await assertNoBlockingA11y(page, "/admin/offertory desktop");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoBlockingA11y(page, "/admin/offertory mobile");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
