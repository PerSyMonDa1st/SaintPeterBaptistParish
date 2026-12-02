import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./e2e/fixtures/admin-test";
import { QA_PREFIX, SEED_IDS, cleanupQaTestRecords, closeTestDbPool, makeRunTag } from "./e2e/helpers/db";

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

test.describe("Finance, Ledger & Official Receipts (/admin/finance) — Expenses, Adjustments, Standalone OR & Void", () => {
  test.afterEach(async () => {
    await cleanupQaTestRecords();
  });

  test.afterAll(async () => {
    await cleanupQaTestRecords();
    await closeTestDbPool();
  });

  test("1. Ledger Entries & Expenses — Create Expense, Read in Table, Reverse Expense Modal, 409 Guard & Manual Adjustment", async ({
    page,
    allowApiErrors,
  }) => {
    const tag = makeRunTag();
    const expDesc = `${QA_PREFIX} Utility Bill ${tag}`;
    const adjDesc = `${QA_PREFIX} Bank fee reconciliation ${tag}`;

    await page.goto("/admin/finance", { waitUntil: "networkidle" });
    await expect(page.locator("#exp-fund option")).not.toHaveCount(0);

    // Post Expense
    await page.getByPlaceholder("Category (UTILITIES)").fill("UTILITIES");
    await page.getByPlaceholder("Amount (PHP)").fill("425.50");
    await page.getByPlaceholder("Description").fill(expDesc);

    const [expRes] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/ledger/expenses") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Post Expense" }).click(),
    ]);
    expect(expRes.status()).toBe(201);
    const expId = ((await expRes.json()) as { entry: { id: string } }).entry.id;

    await page.reload({ waitUntil: "networkidle" });
    const expRow = page.locator("tr", { hasText: expDesc });
    await expect(expRow).toBeVisible();
    await expect(expRow).toContainText("-PHP 425.50");

    // Reverse Expense via Modal -> Reload -> Assert Reversed & reversal row present
    await expRow.getByRole("button", { name: "Reverse" }).click();
    const revDialog = page.getByRole("dialog", { name: "Reverse Parish Expense" });
    await expect(revDialog).toBeVisible();
    await revDialog.locator("#reverse-exp-reason").fill(`${QA_PREFIX} Entered wrong voucher ${tag}`);

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/ledger/adjustments") && r.request().method() === "POST"
      ),
      revDialog.getByRole("button", { name: "Confirm Reversal" }).click(),
    ]);
    await expect(revDialog).toBeHidden();

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("tr", { hasText: expDesc })).toContainText(/Reversed/i);
    await expect(page.locator("tr", { hasText: `Entered wrong voucher ${tag}` })).toContainText("PHP 425.50");

    // Double-reversal blocked with 409
    allowApiErrors.allow("/api/admin/ledger/adjustments", [409]);
    expect(
      (
        await page.request.post("/api/admin/ledger/adjustments", {
          data: { reverseEntryId: expId, reason: `${QA_PREFIX} Duplicate reversal` },
        })
      ).status()
    ).toBe(409);

    // Post Manual Adjustment via Modal -> Reload -> Present
    await page.getByRole("button", { name: "Post Adjustment" }).click();
    const adjDialog = page.getByRole("dialog", { name: "Post Ledger Adjustment" });
    await expect(adjDialog).toBeVisible();
    await adjDialog.locator("#adj-pesos").fill("75");
    await adjDialog.locator("#adj-desc").fill(adjDesc);

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/ledger/adjustments") && r.request().method() === "POST"
      ),
      adjDialog.getByRole("button", { name: "Save Adjustment" }).click(),
    ]);
    await expect(adjDialog).toBeHidden();

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("tr", { hasText: adjDesc })).toContainText("PHP 75.00");
  });

  test("2. Standalone Official Receipts, PDF/CSV Reports, Void Modal & 400 Guards", async ({
    page,
    allowApiErrors,
  }) => {
    const tag = makeRunTag();
    const payerName = `${QA_PREFIX} Baptism Fee ${tag}`;

    await page.goto("/admin/finance", { waitUntil: "networkidle" });

    // Issue Standalone OR via Modal
    await page.getByRole("button", { name: "Issue Official Receipt" }).click();
    const issueDialog = page.getByRole("dialog", { name: "Issue Standalone Official Receipt" });
    await expect(issueDialog).toBeVisible();
    await issueDialog.locator("#issue-or-source").selectOption("SACRAMENT_FEE");
    await issueDialog.locator("#issue-or-fund").selectOption(SEED_IDS.GEN_FUND_ID);
    await issueDialog.locator("#issue-or-payer").fill(payerName);
    await issueDialog.locator("#issue-or-pesos").fill("600");
    await issueDialog.locator("#issue-or-desc").fill(`${QA_PREFIX} Baptism stipend ${tag}`);

    const [issueRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/receipts") && r.request().method() === "POST"),
      issueDialog.getByRole("button", { name: "Issue Receipt" }).click(),
    ]);
    expect(issueRes.status()).toBe(201);
    const issuedJson = (await issueRes.json()) as {
      receipt: { id: string; orNumber: string };
      receiptPdfUrl: string;
    };
    await expect(issueDialog).toBeHidden();

    // Receipt PDF endpoint & Reports CSV/PDF return 200
    const pdfRes = await page.request.get(issuedJson.receiptPdfUrl);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()["content-type"]).toContain("application/pdf");

    const csvRes = await page.request.get("/api/admin/reports/financial?fromDate=2026-01-01&toDate=2026-12-31&format=csv");
    expect(csvRes.status()).toBe(200);
    expect(csvRes.headers()["content-type"]).toContain("text/csv");

    await page.reload({ waitUntil: "networkidle" });
    const orRow = page.locator("tr", { hasText: issuedJson.receipt.orNumber });
    await expect(orRow).toBeVisible();
    await expect(orRow).toContainText(payerName);
    await expect(orRow).toContainText(/Issued/i);

    // Void Official Receipt via Modal (Cancel then Confirm) -> Reload -> Voided
    await orRow.getByRole("button", { name: "Void" }).click();
    const voidDialog = page.getByRole("dialog", { name: /Void Official Receipt/i });
    await expect(voidDialog).toBeVisible();
    await voidDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(voidDialog).toBeHidden();

    await orRow.getByRole("button", { name: "Void" }).click();
    await voidDialog.locator("#void-receipt-reason").fill(`${QA_PREFIX} Duplicate OR issued ${tag}`);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/void") && r.request().method() === "POST"),
      voidDialog.getByRole("button", { name: "Confirm Void" }).click(),
    ]);
    await expect(voidDialog).toBeHidden();

    await page.reload({ waitUntil: "networkidle" });
    await expect(
      page.locator("tr", { hasText: issuedJson.receipt.orNumber }).filter({ hasText: payerName }),
    ).toContainText(/Voided/i);

    // 400 validation checks
    allowApiErrors.allow("/api/admin/receipts/", [400]);
    allowApiErrors.allow("/api/admin/reports/financial", [400]);
    expect((await page.request.get("/api/admin/receipts/not-a-uuid/pdf")).status()).toBe(400);
    expect((await page.request.get("/api/admin/reports/financial?fromDate=bad-date")).status()).toBe(400);
  });

  test("3. UI Health — WCAG 2.2 AA (base & open modals) and zero overflow at 1440x900 & 390x844", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/admin/finance", { waitUntil: "networkidle" });
    await assertNoBlockingA11y(page, "/admin/finance desktop");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await page.getByRole("button", { name: "Issue Official Receipt" }).click();
    await expect(page.getByRole("dialog", { name: "Issue Standalone Official Receipt" })).toBeVisible();
    await assertNoBlockingA11y(page, "/admin/finance Issue Receipt modal");
    await page.keyboard.press("Escape");

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoBlockingA11y(page, "/admin/finance mobile");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
