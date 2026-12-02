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

test.describe("Parish Registry (/admin/registry) — Families, Parishioners, Ministries & Memberships", () => {
  test.afterEach(async () => {
    await cleanupQaTestRecords();
  });

  test.afterAll(async () => {
    await cleanupQaTestRecords();
    await closeTestDbPool();
  });

  test("1. Families — Standalone Create, Read, Edit Modal, Linked-Member 409 Guard & Delete", async ({
    page,
    allowApiErrors,
  }) => {
    const tag = makeRunTag();
    const famName = `${QA_PREFIX} Family ${tag}`;
    const updatedFamName = `${QA_PREFIX} Family Edited ${tag}`;

    await page.goto("/admin/registry", { waitUntil: "networkidle" });

    // Create standalone Family
    await page.locator("#fam-name").fill(famName);
    await page.locator("#fam-zone").fill("Zone 3");
    await page.locator("#fam-phone").fill("+63 917 222 1111");

    const [createRes] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/registry/families") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Add Family" }).click(),
    ]);
    expect(createRes.status()).toBe(201);
    const famId = ((await createRes.json()) as { family: { id: string } }).family.id;

    await page.reload({ waitUntil: "networkidle" });
    const famItem = page.locator("li", { hasText: famName });
    await expect(famItem).toBeVisible();
    await expect(famItem).toContainText("Zone 3");

    // Edit Family Modal -> Update -> Reload
    await famItem.getByRole("button", { name: "Edit Family" }).click();
    const editDialog = page.getByRole("dialog", { name: "Edit Family Household" });
    await expect(editDialog).toBeVisible();
    await editDialog.locator("#edit-fam-name").fill(updatedFamName);
    await editDialog.locator("#edit-fam-zone").fill("Zone 4");

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/registry/families/${famId}`) && r.request().method() === "PATCH"
      ),
      editDialog.getByRole("button", { name: "Save Family" }).click(),
    ]);
    await expect(editDialog).toBeHidden();

    await page.reload({ waitUntil: "networkidle" });
    const updatedFamItem = page.locator("li", { hasText: updatedFamName });
    await expect(updatedFamItem).toContainText("Zone 4");

    // Link a parishioner to verify 409 delete guard, then remove parishioner and delete family
    const parRes = await page.request.post("/api/admin/registry/parishioners", {
      data: {
        familyId: famId,
        firstName: `${QA_PREFIX} LinkedMem`,
        lastName: `Fam${tag}`,
      },
    });
    expect(parRes.status()).toBe(201);
    const parId = ((await parRes.json()) as { parishioner: { id: string } }).parishioner.id;

    allowApiErrors.allow(`/api/admin/registry/families/${famId}`, [409]);
    await updatedFamItem.getByRole("button", { name: "Delete Family" }).click();
    const delDialog = page.getByRole("dialog", { name: "Delete Family Household" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/registry/families/${famId}`) && r.request().method() === "DELETE"
      ),
      delDialog.getByRole("button", { name: "Confirm Deletion" }).click(),
    ]);
    await expect(delDialog.getByRole("alert")).toContainText(/parishioner members are linked/i);
    await delDialog.getByRole("button", { name: "Cancel" }).click();

    expect((await page.request.delete(`/api/admin/registry/parishioners/${parId}`)).status()).toBe(200);
    await updatedFamItem.getByRole("button", { name: "Delete Family" }).click();
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/registry/families/${famId}`) && r.request().method() === "DELETE"
      ),
      delDialog.getByRole("button", { name: "Confirm Deletion" }).click(),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("li", { hasText: updatedFamName })).toHaveCount(0);
  });

  test("2. Parishioners — Create with Contact Fields, Search (?q=), Edit Modal, Disable/Enable & Delete", async ({
    page,
  }) => {
    const tag = makeRunTag();
    const first = `${QA_PREFIX} Pedro`;
    const last = `Santos${tag}`;
    const updatedLast = `SantosEdited${tag}`;

    await page.goto("/admin/registry", { waitUntil: "networkidle" });

    await page.locator("#par-first").fill(first);
    await page.locator("#par-last").fill(last);
    await page.locator("#par-email").fill(`qa-test-${tag}@example.com`);
    await page.locator("#par-phone").fill("+63 917 333 4444");
    await page.locator("#par-role").fill("Head");

    const [createRes] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/registry/parishioners") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Save Parishioner" }).click(),
    ]);
    expect(createRes.status()).toBe(201);
    const parId = ((await createRes.json()) as { parishioner: { id: string } }).parishioner.id;

    await page.reload({ waitUntil: "networkidle" });
    const item = page.locator("li", { hasText: `${last}, ${first}` });
    await expect(item).toBeVisible();
    await expect(item).toContainText(`qa-test-${tag}@example.com`);

    // Search (?q=)
    await page.locator("#par-search").fill(last);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/registry/parishioners?q=")),
      page.getByRole("button", { name: "Search", exact: true }).click(),
    ]);
    await expect(page.locator("li", { hasText: `${last}, ${first}` })).toBeVisible();
    await page.getByRole("button", { name: "Clear", exact: true }).click();
    await page.waitForResponse(
      (r) => r.url().endsWith("/api/admin/registry/parishioners") && r.request().method() === "GET"
    );

    // Edit Modal -> Update -> Reload
    await item.getByRole("button", { name: "Edit" }).click();
    const editDialog = page.getByRole("dialog", { name: "Edit Parishioner Profile" });
    await expect(editDialog).toBeVisible();
    await editDialog.locator("#edit-par-last").fill(updatedLast);
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/registry/parishioners/${parId}`) && r.request().method() === "PATCH"
      ),
      editDialog.getByRole("button", { name: "Save Parishioner Profile" }).click(),
    ]);
    await expect(editDialog).toBeHidden();

    await page.reload({ waitUntil: "networkidle" });
    const updatedItem = page.locator("li", { hasText: `${updatedLast}, ${first}` });
    await expect(updatedItem).toBeVisible();

    // Disable -> Enable -> Delete
    await updatedItem.getByRole("button", { name: "Disable" }).click();
    const disableDialog = page.getByRole("dialog", { name: "Disable Parishioner Profile" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/registry/parishioners/${parId}`) && r.request().method() === "PATCH"
      ),
      disableDialog.getByRole("button", { name: "Confirm Disable" }).click(),
    ]);
    await expect(updatedItem).toContainText(/Inactive/i);

    await updatedItem.getByRole("button", { name: "Enable" }).click();
    const enableDialog = page.getByRole("dialog", { name: "Enable Parishioner Profile" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/registry/parishioners/${parId}`) && r.request().method() === "PATCH"
      ),
      enableDialog.getByRole("button", { name: "Confirm Enable" }).click(),
    ]);
    await expect(updatedItem).toContainText(/Active/i);

    await updatedItem.getByRole("button", { name: "Delete" }).click();
    const delDialog = page.getByRole("dialog", { name: "Delete Parishioner Profile" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/registry/parishioners/${parId}`) && r.request().method() === "DELETE"
      ),
      delDialog.getByRole("button", { name: "Confirm Deletion" }).click(),
    ]);
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("li", { hasText: `${updatedLast}, ${first}` })).toHaveCount(0);
  });

  test("3. Ministries & Ministry Memberships — Full CRUD, Edit Modals, Referenced 409 Guards & Cleanup", async ({
    page,
    allowApiErrors,
  }) => {
    const tag = makeRunTag();
    const minName = `${QA_PREFIX} Choir ${tag}`;
    const updatedMinName = `${QA_PREFIX} Choir Senior ${tag}`;
    const parFirst = `${QA_PREFIX} Maria`;
    const parLast = `Reyes${tag}`;

    // Create a parishioner via UI/API for membership
    const parRes = await page.request.post("/api/admin/registry/parishioners", {
      data: { firstName: parFirst, lastName: parLast },
    });
    expect(parRes.status()).toBe(201);
    const parId = ((await parRes.json()) as { parishioner: { id: string } }).parishioner.id;

    await page.goto("/admin/registry", { waitUntil: "networkidle" });

    // Create Ministry with Category
    await page.locator("#min-name").fill(minName);
    await page.locator("#min-category").selectOption("YOUTH");
    await page.locator("#min-desc").fill(`${QA_PREFIX} Youth choir`);

    const [minRes] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/registry/ministries") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Add Ministry" }).click(),
    ]);
    expect(minRes.status()).toBe(201);
    const minId = ((await minRes.json()) as { ministry: { id: string } }).ministry.id;

    // Edit Ministry Modal
    const minItem = page.locator("li", { hasText: minName });
    await minItem.getByRole("button", { name: "Edit" }).click();
    const editMinDialog = page.getByRole("dialog", { name: "Edit Parish Ministry" });
    await editMinDialog.locator("#edit-min-name").fill(updatedMinName);
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/registry/ministries/${minId}`) && r.request().method() === "PATCH"
      ),
      editMinDialog.getByRole("button", { name: "Save Ministry" }).click(),
    ]);
    await expect(editMinDialog).toBeHidden();

    // Assign Membership
    await page.locator("#mem-ministry").selectOption(minId);
    await page.locator("#mem-parishioner").selectOption(parId);
    await page.locator("#mem-role").fill("Soprano Lead");
    const [memRes] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/registry/ministries") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Assign Member" }).click(),
    ]);
    expect(memRes.status()).toBe(201);
    const memId = ((await memRes.json()) as { membership: { id: string } }).membership.id;

    await page.reload({ waitUntil: "networkidle" });
    const memItem = page.locator("li", { hasText: `${parLast}, ${parFirst}` }).filter({
      hasText: updatedMinName,
    });
    await expect(memItem).toBeVisible();
    await expect(memItem).toContainText("Soprano Lead");

    // Edit Membership Modal -> Update -> Reload
    await memItem.getByRole("button", { name: "Edit" }).click();
    const editMemDialog = page.getByRole("dialog", { name: "Edit Ministry Membership" });
    await editMemDialog.locator("#edit-mem-role").fill("Choir Director");
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/registry/memberships/${memId}`) && r.request().method() === "PATCH"
      ),
      editMemDialog.getByRole("button", { name: "Save Membership" }).click(),
    ]);
    await expect(editMemDialog).toBeHidden();
    await expect(memItem).toContainText("Choir Director");

    // Referenced Ministry & Parishioner return 409 while membership exists
    allowApiErrors.allow(`/api/admin/registry/ministries/${minId}`, [409]);
    allowApiErrors.allow(`/api/admin/registry/parishioners/${parId}`, [409]);
    expect((await page.request.delete(`/api/admin/registry/ministries/${minId}`)).status()).toBe(409);
    expect((await page.request.delete(`/api/admin/registry/parishioners/${parId}`)).status()).toBe(409);

    // Remove Membership via ConfirmDialog -> then Delete Ministry & Parishioner
    await memItem.getByRole("button", { name: "Remove" }).click();
    const remDialog = page.getByRole("dialog", { name: "Remove Ministry Member" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/registry/memberships/${memId}`) && r.request().method() === "DELETE"
      ),
      remDialog.getByRole("button", { name: "Confirm Removal" }).click(),
    ]);
    await expect(remDialog).toBeHidden();

    const refreshedMinItem = page.locator("li", { hasText: updatedMinName });
    await refreshedMinItem.getByRole("button", { name: "Delete" }).click();
    const delMinDialog = page.getByRole("dialog", { name: "Delete Parish Ministry" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/registry/ministries/${minId}`) && r.request().method() === "DELETE"
      ),
      delMinDialog.getByRole("button", { name: "Confirm Deletion" }).click(),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("li", { hasText: updatedMinName })).toHaveCount(0);
    await expect(page.locator("li", { hasText: "Choir Director" })).toHaveCount(0);
  });

  test("4. Validation 400 Guards & UI Health — WCAG 2.2 AA (base & open modal) and zero overflow", async ({
    page,
    allowApiErrors,
  }) => {
    allowApiErrors.allow("/api/admin/registry/", [400]);
    expect((await page.request.get("/api/admin/registry/families/not-a-uuid")).status()).toBe(400);
    expect((await page.request.get("/api/admin/registry/parishioners/not-a-uuid")).status()).toBe(400);
    expect((await page.request.get("/api/admin/registry/ministries/not-a-uuid")).status()).toBe(400);
    expect((await page.request.get("/api/admin/registry/memberships/not-a-uuid")).status()).toBe(400);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/admin/registry", { waitUntil: "networkidle" });
    await assertNoBlockingA11y(page, "/admin/registry desktop");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // Open Edit modal on first ministry if present
    const editBtn = page.getByRole("button", { name: "Edit" }).first();
    if ((await editBtn.count()) > 0) {
      await editBtn.click();
      await assertNoBlockingA11y(page, "/admin/registry Edit modal");
      await page.keyboard.press("Escape");
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoBlockingA11y(page, "/admin/registry mobile");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
