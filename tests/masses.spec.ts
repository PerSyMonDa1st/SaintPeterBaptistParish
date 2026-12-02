import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./e2e/fixtures/admin-test";
import {
  QA_PREFIX,
  cleanupQaTestRecords,
  closeTestDbPool,
  makeRunTag,
  seedMassIntention,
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

test.describe("Masses (/admin/masses) — Mass Schedules, Mass Intentions & Sheet PDF", () => {
  test.afterEach(async () => {
    await cleanupQaTestRecords();
  });

  test.afterAll(async () => {
    await cleanupQaTestRecords();
    await closeTestDbPool();
  });

  test("1. Mass Schedules — Full CRUD Persistence, Toggle Modal, Delete Modal & 409 Referenced Guard", async ({
    page,
    allowApiErrors,
  }) => {
    const tag = makeRunTag();
    const title = `${QA_PREFIX} Dawn Mass ${tag}`;
    const updatedTitle = `${QA_PREFIX} Dawn Mass Edited ${tag}`;

    await page.goto("/admin/masses", { waitUntil: "networkidle" });

    // Create Mass Schedule
    await page.locator("#sched-title").fill(title);
    await page.locator("#sched-day").selectOption("6"); // Saturday
    await page.locator("#sched-time").fill("06:30");
    await page.locator("#sched-language").fill("English");
    await page.locator("#sched-live").check();

    const [createRes] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/masses/schedules") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Add Mass Schedule" }).click(),
    ]);
    expect(createRes.status()).toBe(201);
    const schedId = ((await createRes.json()) as { schedule: { id: string } }).schedule.id;

    // Reload -> Read persistence
    await page.reload({ waitUntil: "networkidle" });
    const item = page.locator("li", { hasText: title });
    await expect(item).toBeVisible();
    await expect(item).toContainText("Saturday · 06:30 PHT · English");
    await expect(item).toContainText("Livestreamed");

    // Edit Modal -> Update -> Reload
    await item.getByRole("button", { name: "Edit" }).click();
    const editDialog = page.getByRole("dialog", { name: "Edit Mass Schedule" });
    await expect(editDialog).toBeVisible();
    await editDialog.locator("#edit-sched-title-input").fill(updatedTitle);
    await editDialog.locator("#edit-sched-lang").fill("Tagalog");

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/masses/schedules/${schedId}`) && r.request().method() === "PATCH"
      ),
      editDialog.getByRole("button", { name: "Save Schedule" }).click(),
    ]);
    await expect(editDialog).toBeHidden();

    await page.reload({ waitUntil: "networkidle" });
    const updatedItem = page.locator("li", { hasText: updatedTitle });
    await expect(updatedItem).toBeVisible();
    await expect(updatedItem).toContainText("Tagalog");

    // Disable -> Enable Confirmation Modals
    await updatedItem.getByRole("button", { name: "Disable" }).click();
    const disableDialog = page.getByRole("dialog", { name: "Disable Mass Schedule" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/masses/schedules/${schedId}`) && r.request().method() === "PATCH"
      ),
      disableDialog.getByRole("button", { name: "Confirm Disable" }).click(),
    ]);
    await expect(updatedItem).toContainText(/Inactive/i);

    await updatedItem.getByRole("button", { name: "Enable" }).click();
    const enableDialog = page.getByRole("dialog", { name: "Enable Mass Schedule" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/masses/schedules/${schedId}`) && r.request().method() === "PATCH"
      ),
      enableDialog.getByRole("button", { name: "Confirm Enable" }).click(),
    ]);
    await expect(updatedItem).toContainText(/Active/i);

    // Create a linked intention via API and verify schedule delete returns 409 inside dialog
    const intRes = await page.request.post("/api/admin/masses/intentions", {
      data: {
        massScheduleId: schedId,
        targetMassDate: "2028-07-08",
        targetMassTime: "06:30",
        intentionType: "THANKSGIVING",
        offeredFor: `${QA_PREFIX} Linked Intention ${tag}`,
        requestedByName: `${QA_PREFIX} Sender ${tag}`,
      },
    });
    expect(intRes.status()).toBe(201);
    const linkedIntId = ((await intRes.json()) as { intention: { id: string } }).intention.id;

    allowApiErrors.allow(`/api/admin/masses/schedules/${schedId}`, [409]);
    await updatedItem.getByRole("button", { name: "Delete" }).click();
    const delDialog = page.getByRole("dialog", { name: "Delete Mass Schedule" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/masses/schedules/${schedId}`) && r.request().method() === "DELETE"
      ),
      delDialog.getByRole("button", { name: "Confirm Deletion" }).click(),
    ]);
    await expect(delDialog.getByRole("alert")).toContainText(/referenced/i);
    await delDialog.getByRole("button", { name: "Cancel" }).click();

    // Remove the linked intention -> then Delete schedule succeeds & persists across reload
    expect((await page.request.delete(`/api/admin/masses/intentions/${linkedIntId}`)).status()).toBe(200);
    await updatedItem.getByRole("button", { name: "Delete" }).click();
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/masses/schedules/${schedId}`) && r.request().method() === "DELETE"
      ),
      delDialog.getByRole("button", { name: "Confirm Deletion" }).click(),
    ]);
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("li", { hasText: updatedTitle })).toHaveCount(0);
  });

  test("2. Mass Intentions — Walk-In Create, Edit Modal, Sheet PDF, Mark Offered (409 guard), Cancel->Re-Confirm & Delete", async ({
    page,
    allowApiErrors,
  }) => {
    const tag = makeRunTag();
    const offeredFor = `${QA_PREFIX} WalkIn Int ${tag}`;
    const updatedOfferedFor = `${QA_PREFIX} WalkIn Int Edited ${tag}`;
    const seeded = await seedMassIntention(tag);

    await page.goto("/admin/masses", { waitUntil: "networkidle" });

    // Create Walk-in Intention
    await page.locator("#int-date").fill("2028-07-15");
    await page.locator("#int-time").fill("09:00");
    await page.locator("#int-type").selectOption("SOUL");
    await page.locator("#int-offered-for").fill(offeredFor);
    await page.locator("#int-requester").fill(`${QA_PREFIX} Cruz Family ${tag}`);
    await page.locator("#int-stipend").fill("250");

    const [createRes] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/masses/intentions") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Add Mass Intention" }).click(),
    ]);
    expect(createRes.status()).toBe(201);
    const createdId = ((await createRes.json()) as { intention: { id: string } }).intention.id;

    await page.reload({ waitUntil: "networkidle" });
    const row = page.locator("tr", { hasText: offeredFor });
    await expect(row).toBeVisible();
    await expect(row).toContainText(/Pending Approval/i);

    // Edit Modal -> Update -> Confirm
    await row.getByRole("button", { name: "Edit" }).click();
    const editDialog = page.getByRole("dialog", { name: /Edit Mass Intention/i });
    await expect(editDialog).toBeVisible();
    await editDialog.locator("#edit-int-offered").fill(updatedOfferedFor);
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/masses/intentions/${createdId}`) && r.request().method() === "PATCH"
      ),
      editDialog.getByRole("button", { name: "Save Intention" }).click(),
    ]);
    await expect(editDialog).toBeHidden();

    const updatedRow = page.locator("tr", { hasText: updatedOfferedFor });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/masses/intentions/${createdId}`) && r.request().method() === "PATCH"
      ),
      updatedRow.getByRole("button", { name: "Confirm" }).click(),
    ]);
    await expect(updatedRow).toContainText(/Confirmed/i);

    // Verify Celebrant Sheet PDF returns 200 application/pdf
    const pdfRes = await page.request.get("/api/admin/mass-intentions/sheet?date=2028-07-15&format=pdf");
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()["content-type"]).toContain("application/pdf");

    // Mark Offered via ConfirmDialog -> Reload -> Terminal 409 guard
    await updatedRow.getByRole("button", { name: "Mark Offered" }).click();
    const offerDialog = page.getByRole("dialog", { name: "Mark Mass Intention Offered" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/masses/intentions/${createdId}`) && r.request().method() === "PATCH"
      ),
      offerDialog.getByRole("button", { name: "Confirm Offered" }).click(),
    ]);
    await page.reload({ waitUntil: "networkidle" });
    const offeredRow = page.locator("tr", { hasText: updatedOfferedFor });
    await expect(offeredRow).toContainText(/Offered/i);
    await expect(offeredRow).toContainText("Finalized");

    allowApiErrors.allow(`/api/admin/masses/intentions/${createdId}`, [409]);
    expect(
      (
        await page.request.patch(`/api/admin/masses/intentions/${createdId}`, {
          data: { status: "CANCELLED" },
        })
      ).status()
    ).toBe(409);
    expect((await page.request.delete(`/api/admin/masses/intentions/${createdId}`)).status()).toBe(409);

    // Seeded intention: Cancel via modal -> Re-Confirm (verifies unique eventVersion / no dedupeKey collision) -> Delete
    const seededRow = page.locator("tr", { hasText: seeded.offeredFor });
    await seededRow.getByRole("button", { name: "Cancel" }).click();
    const cancelDialog = page.getByRole("dialog", { name: "Cancel Mass Intention" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/masses/intentions/${seeded.id}`) && r.request().method() === "PATCH"
      ),
      cancelDialog.getByRole("button", { name: "Confirm Cancellation" }).click(),
    ]);
    await expect(seededRow).toContainText(/Cancelled/i);

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/masses/intentions/${seeded.id}`) && r.request().method() === "PATCH"
      ),
      seededRow.getByRole("button", { name: "Confirm" }).click(),
    ]);
    await expect(seededRow).toContainText(/Confirmed/i);

    await seededRow.getByRole("button", { name: "Delete" }).click();
    const delDialog = page.getByRole("dialog", { name: "Delete Mass Intention" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/masses/intentions/${seeded.id}`) && r.request().method() === "DELETE"
      ),
      delDialog.getByRole("button", { name: "Confirm Deletion" }).click(),
    ]);
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("tr", { hasText: seeded.offeredFor })).toHaveCount(0);
  });

  test("3. Validation 400 Guards & UI Health — WCAG 2.2 AA (base & open modals) and zero overflow", async ({
    page,
    allowApiErrors,
  }) => {
    const tag = makeRunTag();
    const seeded = await seedMassIntention(tag);

    allowApiErrors.allow("/api/admin/masses/", [400]);
    allowApiErrors.allow("/api/admin/mass-intentions/", [400]);
    expect((await page.request.get("/api/admin/masses/schedules/not-a-uuid")).status()).toBe(400);
    expect((await page.request.get("/api/admin/masses/intentions/not-a-uuid")).status()).toBe(400);
    expect((await page.request.get("/api/admin/mass-intentions/sheet?date=bad-date")).status()).toBe(400);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/admin/masses", { waitUntil: "networkidle" });
    await assertNoBlockingA11y(page, "/admin/masses desktop");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    const row = page.locator("tr", { hasText: seeded.offeredFor });
    await row.getByRole("button", { name: "Edit" }).click();
    await expect(page.getByRole("dialog", { name: /Edit Mass Intention/i })).toBeVisible();
    await assertNoBlockingA11y(page, "/admin/masses Edit Intention modal");
    await page.keyboard.press("Escape");

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoBlockingA11y(page, "/admin/masses mobile");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
