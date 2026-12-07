import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./e2e/fixtures/admin-test";
import {
  QA_PREFIX,
  cleanupQaTestRecords,
  closeTestDbPool,
  makeRunTag,
  seedPendingBankDonationWithProof,
} from "./e2e/helpers/db";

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

test.describe("Giving, Parish Funds, Donations & Pledges (/admin/giving) — Full CRUD, Modals & UI Health", () => {
  test.afterEach(async () => {
    await cleanupQaTestRecords();
  });

  test.afterAll(async () => {
    await cleanupQaTestRecords();
    await closeTestDbPool();
  });

  test("1. Parish Funds — Full CRUD persistence (Create, Read, Edit modal, Disable/Enable & Delete confirmation modals)", async ({
    page,
  }) => {
    const tag = makeRunTag();
    const shortCode = `QA${tag.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 8)}`;
    const initialName = `${QA_PREFIX} Fund ${tag}`;
    const updatedName = `${QA_PREFIX} Fund Edited ${tag}`;
    const updatedDesc = `${QA_PREFIX} Fund description ${tag}`;

    await page.goto("/admin/giving", { waitUntil: "networkidle" });
    await expect(page.locator("main form").first().locator("select option")).not.toHaveCount(0);

    // Create
    await page.locator("#fund-code").fill(shortCode);
    await page.locator("#fund-name").fill(initialName);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/funds") && r.request().method() === "POST"),
      page.getByRole("button", { name: "Add Fund" }).click(),
    ]);
    await expect(page.getByRole("main").getByText("Parish fund created.")).toBeVisible();

    // Reload -> Read persistence
    await page.reload({ waitUntil: "networkidle" });
    const fundItem = page.locator("li", { hasText: initialName });
    await expect(fundItem).toBeVisible();
    await expect(fundItem).toContainText(shortCode);
    await expect(fundItem).toContainText(/Active/i);

    // Edit modal -> Update
    await fundItem.getByRole("button", { name: "Edit" }).click();
    const editDialog = page.getByRole("dialog", { name: new RegExp(`Edit Parish Fund \\(${shortCode}\\)`) });
    await expect(editDialog).toBeVisible();
    await editDialog.locator("#edit-fund-name").fill(updatedName);
    await editDialog.locator("#edit-fund-desc").fill(updatedDesc);
    await editDialog.locator("#edit-fund-public").uncheck();

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/funds/") && r.request().method() === "PATCH"),
      editDialog.getByRole("button", { name: "Save Fund" }).click(),
    ]);
    await expect(editDialog).toBeHidden();

    await page.reload({ waitUntil: "networkidle" });
    const editedItem = page.locator("li", { hasText: updatedName });
    await expect(editedItem).toBeVisible();
    await expect(editedItem).toContainText(updatedDesc);

    // Disable -> Confirmation modal (Cancel then Confirm) -> absent from Walk-In active dropdown
    await editedItem.getByRole("button", { name: "Disable" }).click();
    const disableDialog = page.getByRole("dialog", { name: "Deactivate Parish Fund" });
    await expect(disableDialog).toBeVisible();
    await disableDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(disableDialog).toBeHidden();

    await editedItem.getByRole("button", { name: "Disable" }).click();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/funds/") && r.request().method() === "PATCH"),
      disableDialog.getByRole("button", { name: "Confirm Deactivation" }).click(),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    const disabledItem = page.locator("li", { hasText: updatedName });
    await expect(disabledItem).toContainText(/Inactive/i);
    await expect(page.locator("#walkin-fund option", { hasText: shortCode })).toHaveCount(0);

    // Enable -> Confirmation modal
    await disabledItem.getByRole("button", { name: "Enable" }).click();
    const enableDialog = page.getByRole("dialog", { name: "Reactivate Parish Fund" });
    await expect(enableDialog).toBeVisible();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/funds/") && r.request().method() === "PATCH"),
      enableDialog.getByRole("button", { name: "Confirm Reactivation" }).click(),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    const reEnabledItem = page.locator("li", { hasText: updatedName });
    await expect(reEnabledItem).toContainText(/Active/i);
    await expect(page.locator("#walkin-fund option", { hasText: shortCode })).toHaveCount(1);

    // Delete -> Confirmation modal (Cancel then Confirm) -> Reload removal
    await reEnabledItem.getByRole("button", { name: "Delete" }).click();
    const deleteDialog = page.getByRole("dialog", { name: "Delete Parish Fund" });
    await expect(deleteDialog).toBeVisible();
    await deleteDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(reEnabledItem).toBeVisible();

    await reEnabledItem.getByRole("button", { name: "Delete" }).click();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/funds/") && r.request().method() === "DELETE"),
      deleteDialog.getByRole("button", { name: "Confirm Delete" }).click(),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("li", { hasText: updatedName })).toHaveCount(0);
    await expect(page.locator("li", { hasText: shortCode })).toHaveCount(0);
  });

  test("2. Parish Funds — Blocks permanent delete (409) when linked to donations and advises deactivation", async ({
    page,
    allowApiErrors,
  }) => {
    allowApiErrors.allow("/api/admin/funds/", [409]);

    const tag = makeRunTag();
    const shortCode = `QAL${tag.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 7)}`;
    const fundName = `${QA_PREFIX} Linked Fund ${tag}`;

    await page.goto("/admin/giving", { waitUntil: "networkidle" });
    await page.locator("#fund-code").fill(shortCode);
    await page.locator("#fund-name").fill(fundName);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/funds") && r.request().method() === "POST"),
      page.getByRole("button", { name: "Add Fund" }).click(),
    ]);

    // Record walk-in donation against the new fund
    const fundOptionValue = await page.locator("#walkin-fund option", { hasText: shortCode }).getAttribute("value");
    expect(fundOptionValue).toBeTruthy();
    await page.locator("#walkin-fund").selectOption(fundOptionValue!);
    await page.locator("#walkin-donor").fill(`${QA_PREFIX} Linked Donor ${tag}`);
    await page.locator("#walkin-amount").fill("100");
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/donations/walk-in") && r.request().method() === "POST"),
      page.getByRole("button", { name: /Record & Issue OR/i }).click(),
    ]);

    const fundItem = page.locator("li", { hasText: fundName });
    await fundItem.getByRole("button", { name: "Delete" }).click();
    const deleteDialog = page.getByRole("dialog", { name: "Delete Parish Fund" });
    await expect(deleteDialog).toBeVisible();

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/funds/") && r.request().method() === "DELETE"),
      deleteDialog.getByRole("button", { name: "Confirm Delete" }).click(),
    ]);
    await expect(deleteDialog.getByRole("alert")).toContainText(/deactivate the fund instead/i);
    await deleteDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(fundItem).toBeVisible();
  });

  test("3. Donations — Walk-in Create, Void modal, Bank Proof Viewer, Verify & Reject modals", async ({
    page,
  }) => {
    const tag1 = makeRunTag();
    const tag2 = makeRunTag();
    const walkInDonor = `${QA_PREFIX} WalkIn ${tag1}`;
    const bankConfirm = await seedPendingBankDonationWithProof(tag1);
    const bankReject = await seedPendingBankDonationWithProof(tag2);

    await page.goto("/admin/giving", { waitUntil: "networkidle" });
    await expect(page.locator("#walkin-fund option")).not.toHaveCount(0);
    await expect(page.locator("#walkin-proof")).toBeVisible();

    // Walk-in cash donation -> Issued OR -> Reload -> Void via modal
    await page.locator("#walkin-donor").fill(walkInDonor);
    await page.locator("#walkin-amount").fill("250");
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/donations/walk-in") && r.request().method() === "POST"),
      page.getByRole("button", { name: /Record & Issue OR/i }).click(),
    ]);
    await expect(page.getByText(/Issued OR:/i)).toBeVisible();

    await page.reload({ waitUntil: "networkidle" });
    const walkInRow = page.locator("tr", { hasText: walkInDonor });
    await expect(walkInRow).toBeVisible();
    await expect(walkInRow.locator('a[href*="/api/admin/receipts/"]')).toBeVisible();

    await walkInRow.getByRole("button", { name: "Void" }).click();
    const voidDialog = page.getByRole("dialog", { name: /Void Official Receipt/i });
    await expect(voidDialog).toBeVisible();
    await voidDialog.locator("#void-reason").fill(`${QA_PREFIX} Entered wrong amount ${tag1}`);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/void") && r.request().method() === "POST"),
      voidDialog.getByRole("button", { name: "Confirm Void" }).click(),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("tr", { hasText: walkInDonor })).toContainText(/Voided/i);

    // Bank transfer #1: Proof viewer link + Verify confirmation modal
    const confirmRow = page.locator("tr", { hasText: bankConfirm.donorName });
    await expect(confirmRow).toBeVisible();
    await expect(
      confirmRow.locator(`a[href="/api/admin/documents/${bankConfirm.attachmentId}/download"]`)
    ).toBeVisible();

    await confirmRow.getByRole("button", { name: "Verify" }).click();
    const verifyDialog = page.getByRole("dialog", { name: "Confirm Bank Transfer Verification" });
    await expect(verifyDialog).toBeVisible();
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/donations/${bankConfirm.donationId}/verify`) && r.request().method() === "POST"
      ),
      verifyDialog.getByRole("button", { name: "Confirm Verification" }).click(),
    ]);

    // Bank transfer #2: Reject modal
    const rejectRow = page.locator("tr", { hasText: bankReject.donorName });
    await expect(rejectRow).toBeVisible();
    await rejectRow.getByRole("button", { name: "Reject" }).click();
    const rejectDialog = page.getByRole("dialog", { name: "Reject Bank Transfer" });
    await expect(rejectDialog).toBeVisible();
    await rejectDialog.locator("#reject-reason").fill(`${QA_PREFIX} Unreadable deposit slip ${tag2}`);
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/donations/${bankReject.donationId}/verify`) && r.request().method() === "POST"
      ),
      rejectDialog.getByRole("button", { name: "Confirm Rejection" }).click(),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    const confirmedRow = page.locator("tr", { hasText: bankConfirm.donorName });
    await expect(confirmedRow).toContainText(/Confirmed/i);
    await expect(confirmedRow.locator('a[href*="/api/admin/receipts/"]')).toBeVisible();
    await expect(confirmedRow.getByRole("button", { name: "Void" })).toBeVisible();

    const rejectedRow = page.locator("tr", { hasText: bankReject.donorName });
    await expect(rejectedRow).toContainText(/Rejected/i);
  });

  test("4. Recurring Pledges — Full CRUD persistence (Create, Read, Edit modal, Pause/Resume & Delete confirmation modals)", async ({
    page,
  }) => {
    const tag = makeRunTag();
    const initialDonor = `${QA_PREFIX} Pledge Donor ${tag}`;
    const editedDonor = `${QA_PREFIX} Pledge Edited ${tag}`;

    await page.goto("/admin/giving", { waitUntil: "networkidle" });
    await expect(page.locator("#pledge-fund option")).not.toHaveCount(0);

    // Create Pledge
    await page.locator("#pledge-donor").fill(initialDonor);
    await page.locator("#pledge-amount").fill("500");
    await page.locator("#pledge-frequency").selectOption("MONTHLY");
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/pledges") && r.request().method() === "POST"),
      page.getByRole("button", { name: "Create Pledge" }).click(),
    ]);
    await expect(page.getByRole("main").getByText("Recurring pledge created.")).toBeVisible();

    // Reload -> Read persistence
    await page.reload({ waitUntil: "networkidle" });
    const row = page.locator("tr", { hasText: initialDonor });
    await expect(row).toBeVisible();
    await expect(row).toContainText("PHP 500.00");
    await expect(row).toContainText("MONTHLY");
    await expect(row).toContainText(/Active/i);

    // Edit modal -> Update
    await row.getByRole("button", { name: "Edit" }).click();
    const editDialog = page.getByRole("dialog", { name: /Edit Recurring Pledge/i });
    await expect(editDialog).toBeVisible();
    await editDialog.locator("#edit-pledge-donor").fill(editedDonor);
    await editDialog.locator("#edit-pledge-amount").fill("750");
    await editDialog.locator("#edit-pledge-frequency").selectOption("QUARTERLY");
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/pledges/") && r.request().method() === "PATCH"),
      editDialog.getByRole("button", { name: "Save Pledge" }).click(),
    ]);
    await expect(editDialog).toBeHidden();

    await page.reload({ waitUntil: "networkidle" });
    const editedRow = page.locator("tr", { hasText: editedDonor });
    await expect(editedRow).toBeVisible();
    await expect(editedRow).toContainText("PHP 750.00");
    await expect(editedRow).toContainText("QUARTERLY");

    // Pause -> Confirmation modal
    await editedRow.getByRole("button", { name: "Pause" }).click();
    const pauseDialog = page.getByRole("dialog", { name: "Pause Recurring Pledge" });
    await expect(pauseDialog).toBeVisible();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/pledges/") && r.request().method() === "PATCH"),
      pauseDialog.getByRole("button", { name: "Confirm Pause" }).click(),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    const pausedRow = page.locator("tr", { hasText: editedDonor });
    await expect(pausedRow).toContainText(/Paused/i);

    // Resume -> Confirmation modal
    await pausedRow.getByRole("button", { name: "Resume" }).click();
    const resumeDialog = page.getByRole("dialog", { name: "Resume Recurring Pledge" });
    await expect(resumeDialog).toBeVisible();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/pledges/") && r.request().method() === "PATCH"),
      resumeDialog.getByRole("button", { name: "Confirm Resume" }).click(),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    const resumedRow = page.locator("tr", { hasText: editedDonor });
    await expect(resumedRow).toContainText(/Active/i);

    // Delete -> Confirmation modal (Cancel then Confirm) -> Reload removal
    await resumedRow.getByRole("button", { name: "Delete" }).click();
    const deleteDialog = page.getByRole("dialog", { name: "Delete Recurring Pledge" });
    await expect(deleteDialog).toBeVisible();
    await deleteDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(resumedRow).toBeVisible();

    await resumedRow.getByRole("button", { name: "Delete" }).click();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/pledges/") && r.request().method() === "DELETE"),
      deleteDialog.getByRole("button", { name: "Confirm Delete" }).click(),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("tr", { hasText: editedDonor })).toHaveCount(0);
  });

  test("5. API guards: UUID validation and enriched endpoints", async ({ page }) => {
    const badFund = await page.request.get("/api/admin/funds/not-a-uuid");
    expect(badFund.status()).toBe(400);

    const badPledge = await page.request.get("/api/admin/pledges/not-a-uuid");
    expect(badPledge.status()).toBe(400);

    const badVerify = await page.request.post("/api/admin/donations/not-a-uuid/verify", {
      data: { decision: "CONFIRMED" },
    });
    expect(badVerify.status()).toBe(400);

    const badVoid = await page.request.post("/api/admin/receipts/not-a-uuid/void", {
      data: { reason: "Testing invalid UUID" },
    });
    expect(badVoid.status()).toBe(400);

    const donationsRes = await page.request.get("/api/admin/donations");
    expect(donationsRes.status()).toBe(200);
    const donationsJson = (await donationsRes.json()) as { donations: unknown[] };
    expect(Array.isArray(donationsJson.donations)).toBe(true);
  });

  test("6. A11y (WCAG 2.2 AA) — /admin/giving base page, Edit Fund dialog, Delete Fund dialog, and Edit Pledge dialog", async ({
    page,
  }) => {
    const tag = makeRunTag();
    const shortCode = `QAA${tag.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 7)}`;
    const fundName = `${QA_PREFIX} A11y Fund ${tag}`;
    const pledgeDonor = `${QA_PREFIX} A11y Pledge ${tag}`;

    await page.goto("/admin/giving", { waitUntil: "networkidle" });
    await page.locator("#fund-code").fill(shortCode);
    await page.locator("#fund-name").fill(fundName);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/funds") && r.request().method() === "POST"),
      page.getByRole("button", { name: "Add Fund" }).click(),
    ]);

    await page.locator("#pledge-donor").fill(pledgeDonor);
    await page.locator("#pledge-amount").fill("250");
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/pledges") && r.request().method() === "POST"),
      page.getByRole("button", { name: "Create Pledge" }).click(),
    ]);

    await page.setViewportSize({ width: 1440, height: 900 });
    await assertNoBlockingA11y(page, "/admin/giving");

    const fundItem = page.locator("li", { hasText: fundName });
    await fundItem.getByRole("button", { name: "Edit" }).click();
    await expect(page.getByRole("dialog", { name: new RegExp(`Edit Parish Fund \\(${shortCode}\\)`) })).toBeVisible();
    await assertNoBlockingA11y(page, "/admin/giving (Edit Fund dialog)");
    await page.getByRole("button", { name: "Cancel" }).click();

    await fundItem.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByRole("dialog", { name: "Delete Parish Fund" })).toBeVisible();
    await assertNoBlockingA11y(page, "/admin/giving (Delete Fund dialog)");
    await page.getByRole("button", { name: "Cancel" }).click();

    const pledgeRow = page.locator("tr", { hasText: pledgeDonor });
    await pledgeRow.getByRole("button", { name: "Edit" }).click();
    await expect(page.getByRole("dialog", { name: /Edit Recurring Pledge/i })).toBeVisible();
    await assertNoBlockingA11y(page, "/admin/giving (Edit Pledge dialog)");
    await page.getByRole("button", { name: "Cancel" }).click();
  });

  for (const vp of [
    { name: "desktop", width: 1440, height: 900 },
    { name: "mobile", width: 390, height: 844 },
  ] as const) {
    test(`7. Layout overflow (${vp.name} ${vp.width}x${vp.height}) — /admin/giving`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/admin/giving", { waitUntil: "networkidle" });
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        metrics.scrollWidth,
        `Horizontal overflow at ${vp.name}: ${metrics.scrollWidth} > ${metrics.innerWidth}`
      ).toBeLessThanOrEqual(metrics.innerWidth);
    });
  }
});
