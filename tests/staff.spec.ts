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

test.describe("Staff Users (/admin/staff) — Full CRUD, RBAC & UI Health", () => {
  test.afterEach(async () => {
    await cleanupQaTestRecords();
  });

  test.afterAll(async () => {
    await cleanupQaTestRecords();
    await closeTestDbPool();
  });

  test("Full CRUD persistence: Create, Read, Edit Modal Update, Suspend/Restore & Delete confirmation modals", async ({
    page,
  }) => {
    const tag = makeRunTag();
    const email = `qa-test-${tag}@spbp.local`;
    const initialName = `${QA_PREFIX} Staff ${tag}`;
    const editedName = `${QA_PREFIX} Staff Edited ${tag}`;

    await page.goto("/admin/staff", { waitUntil: "networkidle" });

    // 1. Create
    await page.locator("#staff-email").fill(email);
    await page.locator("#staff-fullname").fill(initialName);
    await page.locator("#staff-password").fill("QaTestPass123!");
    await page.locator("#staff-role").selectOption("SECRETARY_STAFF");

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/staff") && r.request().method() === "POST"),
      page.getByRole("button", { name: "Create Staff" }).click(),
    ]);
    await expect(page.getByText("Staff account created.")).toBeVisible();

    // 2. Reload -> Read persistence
    await page.reload({ waitUntil: "networkidle" });
    const row = page.locator("li", { hasText: initialName });
    await expect(row).toBeVisible();
    await expect(row).toContainText(email);
    await expect(row).toContainText("SECRETARY_STAFF");
    await expect(row).toContainText(/Active/i);

    // 3. Edit Modal Update (role -> MINISTRY_LEAD + assigned ministry + name)
    await row.getByRole("button", { name: "Edit" }).click();
    const editDialog = page.getByRole("dialog", { name: "Edit Staff Account" });
    await expect(editDialog).toBeVisible();

    await editDialog.locator("#edit-staff-fullname").fill(editedName);
    await editDialog.locator("#edit-staff-role").selectOption("MINISTRY_LEAD");

    const ministryOptions = editDialog.locator("#edit-staff-ministry option");
    const optionCount = await ministryOptions.count();
    expect(optionCount).toBeGreaterThan(1);
    const secondMinistryValue = await ministryOptions.nth(1).getAttribute("value");
    const secondMinistryLabel = (await ministryOptions.nth(1).innerText()).trim();
    expect(secondMinistryValue).toBeTruthy();
    await editDialog.locator("#edit-staff-ministry").selectOption(secondMinistryValue!);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/staff/") && r.request().method() === "PATCH"),
      editDialog.getByRole("button", { name: "Save Changes" }).click(),
    ]);
    await expect(editDialog).toBeHidden();

    // Reload -> Update persistence
    await page.reload({ waitUntil: "networkidle" });
    const editedRow = page.locator("li", { hasText: editedName });
    await expect(editedRow).toBeVisible();
    await expect(editedRow).toContainText("MINISTRY_LEAD");
    await expect(editedRow).toContainText(secondMinistryLabel);

    // 4. Suspend (Deactivate) Confirmation Modal: Cancel then Confirm
    await editedRow.getByRole("button", { name: "Suspend" }).click();
    const suspendDialog = page.getByRole("dialog", { name: "Deactivate Staff Account" });
    await expect(suspendDialog).toBeVisible();
    await suspendDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(suspendDialog).toBeHidden();
    await expect(editedRow).toContainText(/Active/i);

    await editedRow.getByRole("button", { name: "Suspend" }).click();
    await expect(suspendDialog).toBeVisible();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/staff/") && r.request().method() === "PATCH"),
      suspendDialog.getByRole("button", { name: "Confirm Deactivation" }).click(),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    const suspendedRow = page.locator("li", { hasText: editedName });
    await expect(suspendedRow).toContainText(/Inactive/i);

    // 5. Restore (Reactivate) Confirmation Modal
    await suspendedRow.getByRole("button", { name: "Restore" }).click();
    const restoreDialog = page.getByRole("dialog", { name: "Reactivate Staff Account" });
    await expect(restoreDialog).toBeVisible();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/staff/") && r.request().method() === "PATCH"),
      restoreDialog.getByRole("button", { name: "Confirm Reactivation" }).click(),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    const restoredRow = page.locator("li", { hasText: editedName });
    await expect(restoredRow).toContainText(/Active/i);

    // 6. Delete Confirmation Modal: Cancel then Confirm -> Reload Removal
    await restoredRow.getByRole("button", { name: "Delete" }).click();
    const deleteDialog = page.getByRole("dialog", { name: "Delete Staff Account" });
    await expect(deleteDialog).toBeVisible();
    await deleteDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(deleteDialog).toBeHidden();
    await expect(restoredRow).toBeVisible();

    await restoredRow.getByRole("button", { name: "Delete" }).click();
    await expect(deleteDialog).toBeVisible();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/staff/") && r.request().method() === "DELETE"),
      deleteDialog.getByRole("button", { name: "Confirm Delete" }).click(),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("li", { hasText: editedName })).toHaveCount(0);
    await expect(page.locator("li", { hasText: email })).toHaveCount(0);
  });

  test("API guards: UUID validation, single GET, MINISTRY_LEAD ministry requirement, and self-lockout protection", async ({
    page,
    allowApiErrors,
  }) => {
    allowApiErrors.allow("/api/admin/staff", [400]);

    const badIdRes = await page.request.get("/api/admin/staff/not-a-uuid");
    expect(badIdRes.status()).toBe(400);

    const tag = makeRunTag();
    const missingMinistryRes = await page.request.post("/api/admin/staff", {
      data: {
        email: `qa-test-nomin-${tag}@spbp.local`,
        fullName: `${QA_PREFIX} No Ministry`,
        password: "QaTestPass123!",
        role: "MINISTRY_LEAD",
        ministryId: null,
      },
    });
    expect(missingMinistryRes.status()).toBe(400);

    // Self-deactivation & self-deletion blocked
    const meRes = await page.request.get("/api/admin/auth/me");
    expect(meRes.status()).toBe(200);
    const { user } = (await meRes.json()) as { user: { id: string } };

    const selfDeactivateRes = await page.request.patch(`/api/admin/staff/${user.id}`, {
      data: { isActive: false },
    });
    expect(selfDeactivateRes.status()).toBe(400);

    const selfDeleteRes = await page.request.delete(`/api/admin/staff/${user.id}`);
    expect(selfDeleteRes.status()).toBe(400);

    // Single-item GET works for created user
    const createRes = await page.request.post("/api/admin/staff", {
      data: {
        email: `qa-test-get-${tag}@spbp.local`,
        fullName: `${QA_PREFIX} Single Get ${tag}`,
        password: "QaTestPass123!",
        role: "SECRETARY_STAFF",
      },
    });
    expect(createRes.status()).toBe(201);
    const { staff } = (await createRes.json()) as { staff: { id: string } };

    const singleGetRes = await page.request.get(`/api/admin/staff/${staff.id}`);
    expect(singleGetRes.status()).toBe(200);
    const singleJson = (await singleGetRes.json()) as { staff: { id: string; email: string } };
    expect(singleJson.staff.id).toBe(staff.id);
    expect(singleJson.staff.email).toBe(`qa-test-get-${tag}@spbp.local`);
  });

  test("A11y (WCAG 2.2 AA) — /admin/staff base page, Edit dialog, and Delete confirmation dialog", async ({
    page,
  }) => {
    const tag = makeRunTag();
    const email = `qa-test-a11y-${tag}@spbp.local`;
    const fullName = `${QA_PREFIX} A11y ${tag}`;

    await page.request.post("/api/admin/staff", {
      data: {
        email,
        fullName,
        password: "QaTestPass123!",
        role: "SECRETARY_STAFF",
      },
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/admin/staff", { waitUntil: "networkidle" });
    await assertNoBlockingA11y(page, "/admin/staff");

    const row = page.locator("li", { hasText: fullName });
    await row.getByRole("button", { name: "Edit" }).click();
    await expect(page.getByRole("dialog", { name: "Edit Staff Account" })).toBeVisible();
    await assertNoBlockingA11y(page, "/admin/staff (Edit dialog)");
    await page.getByRole("button", { name: "Cancel" }).click();

    await row.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByRole("dialog", { name: "Delete Staff Account" })).toBeVisible();
    await assertNoBlockingA11y(page, "/admin/staff (Confirm dialog)");
    await page.getByRole("button", { name: "Cancel" }).click();
  });

  for (const vp of [
    { name: "desktop", width: 1440, height: 900 },
    { name: "mobile", width: 390, height: 844 },
  ] as const) {
    test(`Layout overflow (${vp.name} ${vp.width}x${vp.height}) — /admin/staff`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/admin/staff", { waitUntil: "networkidle" });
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
