import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./e2e/fixtures/admin-test";
import {
  QA_PREFIX,
  SEED_IDS,
  cleanupQaTestRecords,
  closeTestDbPool,
  makeRunTag,
  seedSacramentalRequest,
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

test.describe("Sacraments & Registers (/admin/sacraments & /admin/sacraments/registers) — Full CRUD, GiST & UI Health", () => {
  test.afterEach(async () => {
    await cleanupQaTestRecords();
  });

  test.afterAll(async () => {
    await cleanupQaTestRecords();
    await closeTestDbPool();
  });

  test("1. Walk-In Sacramental Request — Create, Assign Venue/Celebrant, Approve modal, Complete modal & Terminal 409 guard", async ({
    page,
    allowApiErrors,
  }) => {
    const tag = makeRunTag();
    const applicantName = `${QA_PREFIX} WalkIn Sac ${tag}`;
    const subjectName = `${QA_PREFIX} Baby ${tag}`;

    await page.goto("/admin/sacraments", { waitUntil: "networkidle" });
    await expect(page.locator("#walkin-venue option")).not.toHaveCount(0);

    await page.locator("#walkin-sacrament").selectOption("BAPTISM");
    await page.locator("#walkin-applicant").fill(applicantName);
    await page.locator("#walkin-phone").fill("+63 917 555 0101");
    await page.locator("#walkin-subject").fill(subjectName);
    await page.locator("#walkin-stipend").fill("500");

    let createdId = "";
    const [createRes] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/sacraments/requests") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Create Walk-In Request" }).click(),
    ]);
    expect(createRes.status()).toBe(201);
    const createdJson = (await createRes.json()) as { request: { id: string } };
    createdId = createdJson.request.id;

    // Reload -> verify Read persistence
    await page.reload({ waitUntil: "networkidle" });
    const row = page.locator("tr", { hasText: applicantName });
    await expect(row).toBeVisible();
    await expect(row).toContainText(subjectName);
    await expect(row).toContainText(/Pending Approval/i);

    // Select venue + celebrant inline -> open Approve modal -> prefilled & confirmed
    const venueSelect = row.locator("select[name^='venue-']");
    const celebrantSelect = row.locator("select[name^='celebrant-']");
    await venueSelect.selectOption(SEED_IDS.PARISH_HALL_ID);

    const celebrantValues = await celebrantSelect.locator("option").allInnerTexts();
    const firstRealCelebrant = await celebrantSelect
      .locator("option")
      .nth(celebrantValues.length > 1 ? 1 : 0)
      .getAttribute("value");
    if (firstRealCelebrant) {
      await celebrantSelect.selectOption(firstRealCelebrant);
    }

    await row.getByRole("button", { name: "Approve" }).click();
    const approveDialog = page.getByRole("dialog", { name: /Approve Sacramental Request/i });
    await expect(approveDialog).toBeVisible();
    await expect(approveDialog.locator("#approve-venue")).toHaveValue(SEED_IDS.PARISH_HALL_ID);

    await approveDialog.locator("#approve-date").fill("2028-04-12");
    await approveDialog.locator("#approve-start").fill("09:00");
    await approveDialog.locator("#approve-end").fill("10:00");

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/sacraments/requests/${createdId}`) && r.request().method() === "PATCH"
      ),
      approveDialog.getByRole("button", { name: "Confirm Approval" }).click(),
    ]);
    await expect(approveDialog).toBeHidden();

    await page.reload({ waitUntil: "networkidle" });
    const approvedRow = page.locator("tr", { hasText: applicantName });
    await expect(approvedRow).toContainText(/Approved/i);
    await expect(approvedRow).toContainText("2028-04-12 · 09:00–10:00 PHT");

    // Mark Complete via ConfirmDialog
    await approvedRow.getByRole("button", { name: "Complete" }).click();
    const completeDialog = page.getByRole("dialog", { name: "Mark Sacramental Request Completed" });
    await expect(completeDialog).toBeVisible();

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/sacraments/requests/${createdId}`) && r.request().method() === "PATCH"
      ),
      completeDialog.getByRole("button", { name: "Confirm Completion" }).click(),
    ]);
    await expect(completeDialog).toBeHidden();

    await page.reload({ waitUntil: "networkidle" });
    const completedRow = page.locator("tr", { hasText: applicantName });
    await expect(completedRow).toContainText(/Completed/i);
    await expect(completedRow).toContainText("Finalized");

    // Terminal 409 guard: COMPLETED request cannot be patched or deleted
    allowApiErrors.allow(`/api/admin/sacraments/requests/${createdId}`, [409]);
    const patchRes = await page.request.patch(`/api/admin/sacraments/requests/${createdId}`, {
      data: { status: "DECLINED" },
    });
    expect(patchRes.status()).toBe(409);
    const delRes = await page.request.delete(`/api/admin/sacraments/requests/${createdId}`);
    expect(delRes.status()).toBe(409);
  });

  test("2. Sacramental Requests — GiST Double-Booking 409 Protection, Missing Docs, Decline & Delete Modals", async ({
    page,
    allowApiErrors,
  }) => {
    const tag = makeRunTag();
    const first = await seedSacramentalRequest(`a-${tag}`);
    const second = await seedSacramentalRequest(`b-${tag}`);

    await page.goto("/admin/sacraments", { waitUntil: "networkidle" });

    // Approve first request with Parish Hall at 2028-05-20 14:00-15:00 PHT
    const rowA = page.locator("tr", { hasText: first.applicantName });
    await rowA.getByRole("button", { name: "Approve" }).click();
    const dialogA = page.getByRole("dialog", { name: /Approve Sacramental Request/i });
    await dialogA.locator("#approve-venue").selectOption(SEED_IDS.PARISH_HALL_ID);
    await dialogA.locator("#approve-date").fill("2028-05-20");
    await dialogA.locator("#approve-start").fill("14:00");
    await dialogA.locator("#approve-end").fill("15:00");
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/sacraments/requests/${first.id}`) && r.request().method() === "PATCH"
      ),
      dialogA.getByRole("button", { name: "Confirm Approval" }).click(),
    ]);
    await expect(dialogA).toBeHidden();

    // Attempt to approve second request overlapping the exact same venue & slot -> 409 inside modal
    allowApiErrors.allow(`/api/admin/sacraments/requests/${second.id}`, [409]);
    const rowB = page.locator("tr", { hasText: second.applicantName });
    await rowB.getByRole("button", { name: "Approve" }).click();
    const dialogB = page.getByRole("dialog", { name: /Approve Sacramental Request/i });
    await dialogB.locator("#approve-venue").selectOption(SEED_IDS.PARISH_HALL_ID);
    await dialogB.locator("#approve-date").fill("2028-05-20");
    await dialogB.locator("#approve-start").fill("14:30");
    await dialogB.locator("#approve-end").fill("15:30");
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes(`/api/admin/sacraments/requests/${second.id}`) &&
          r.request().method() === "PATCH" &&
          r.status() === 409
      ),
      dialogB.getByRole("button", { name: "Confirm Approval" }).click(),
    ]);
    await expect(dialogB.getByRole("alert")).toContainText(/Schedule conflict/i);
    await dialogB.getByRole("button", { name: "Cancel" }).click();
    await expect(dialogB).toBeHidden();

    // Missing Docs modal on second request
    await rowB.getByRole("button", { name: "Missing Docs" }).click();
    const missingDialog = page.getByRole("dialog", { name: /Request Missing Documents/i });
    await expect(missingDialog).toBeVisible();
    await missingDialog.locator("#sacrament-note-input").fill(`${QA_PREFIX} Need baptismal sponsor letter.`);
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/sacraments/requests/${second.id}`) && r.request().method() === "PATCH"
      ),
      missingDialog.getByRole("button", { name: "Send Missing Docs Notice" }).click(),
    ]);
    await expect(rowB).toContainText(/Missing Requirements/i);

    // Decline modal on first request (releases its confirmed slot lock)
    const refreshedRowA = page.locator("tr", { hasText: first.applicantName });
    await refreshedRowA.getByRole("button", { name: "Decline" }).click();
    const declineDialog = page.getByRole("dialog", { name: /Decline Sacramental Request/i });
    await expect(declineDialog).toBeVisible();
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/sacraments/requests/${first.id}`) && r.request().method() === "PATCH"
      ),
      declineDialog.getByRole("button", { name: "Confirm Decline" }).click(),
    ]);
    await expect(refreshedRowA).toContainText(/Declined/i);

    // Delete via confirmation modal -> verify removal after reload
    await refreshedRowA.getByRole("button", { name: "Delete" }).click();
    const delDialog = page.getByRole("dialog", { name: "Delete Sacramental Request" });
    await expect(delDialog).toBeVisible();
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/sacraments/requests/${first.id}`) && r.request().method() === "DELETE"
      ),
      delDialog.getByRole("button", { name: "Confirm Deletion" }).click(),
    ]);
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("tr", { hasText: first.applicantName })).toHaveCount(0);
  });

  test("3. Sacramental Registers — Create, Search (?q=), Edit Modal, Reload & Delete Uncertified Entry", async ({
    page,
  }) => {
    const tag = makeRunTag();
    const lineNum = `${Math.floor(100000 + Math.random() * 900000)}`;
    const subject = `${QA_PREFIX} Groom ${tag}`;
    const spouse = `${QA_PREFIX} Bride ${tag}`;
    const updatedSubject = `${QA_PREFIX} Groom Edited ${tag}`;

    await page.goto("/admin/sacraments/registers", { waitUntil: "networkidle" });
    await page.locator("#reg-type").selectOption("MARRIAGE");
    await page.getByPlaceholder("Book #").fill("77");
    await page.getByPlaceholder("Page #").fill("12");
    await page.getByPlaceholder("Line #").fill(lineNum);
    await page.getByPlaceholder("Subject Full Name").fill(subject);
    await page.locator("#reg-secondary").fill(spouse);
    await page.getByPlaceholder("Celebrant Name").fill(`${QA_PREFIX} Fr. Santos`);

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/sacraments/registers") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Save Register Entry" }).click(),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    const item = page.locator("li", { hasText: subject });
    await expect(item).toBeVisible();
    await expect(item).toContainText(spouse);

    // Search via ?q=
    await page.locator("#reg-search").fill(spouse);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/sacraments/registers?q=")),
      page.getByRole("button", { name: "Search", exact: true }).click(),
    ]);
    await expect(page.locator("li", { hasText: subject })).toBeVisible();

    await page.getByRole("button", { name: "Clear", exact: true }).click();
    await page.waitForResponse(
      (r) => r.url().endsWith("/api/admin/sacraments/registers") && r.request().method() === "GET"
    );

    // Edit Modal -> Update -> Reload
    await item.getByRole("button", { name: "Edit" }).click();
    const editDialog = page.getByRole("dialog", { name: "Edit Sacramental Register Entry" });
    await expect(editDialog).toBeVisible();
    await editDialog.locator("#edit-reg-subject").fill(updatedSubject);

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/sacraments/registers/") && r.request().method() === "PATCH"
      ),
      editDialog.getByRole("button", { name: "Save Register Changes" }).click(),
    ]);
    await expect(editDialog).toBeHidden();

    await page.reload({ waitUntil: "networkidle" });
    const updatedItem = page.locator("li", { hasText: updatedSubject });
    await expect(updatedItem).toBeVisible();

    // Delete uncertified register entry via confirmation modal -> Reload
    await updatedItem.getByRole("button", { name: "Delete" }).click();
    const delDialog = page.getByRole("dialog", { name: "Delete Register Entry" });
    await expect(delDialog).toBeVisible();
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/sacraments/registers/") && r.request().method() === "DELETE"
      ),
      delDialog.getByRole("button", { name: "Confirm Deletion" }).click(),
    ]);
    await expect(delDialog).toBeHidden();

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("li", { hasText: updatedSubject })).toHaveCount(0);
  });

  test("4. Certificates — Issue Modal, PDF 200, Linked Register 409 Delete Guard, Revoke Modal & UUID 400 Guards", async ({
    page,
    allowApiErrors,
  }) => {
    const tag = makeRunTag();
    const lineNum = `${Math.floor(100000 + Math.random() * 900000)}`;
    const subject = `${QA_PREFIX} CertFlow ${tag}`;
    const purpose = `${QA_PREFIX} School Enrollment ${tag}`;

    await page.goto("/admin/sacraments/registers", { waitUntil: "networkidle" });
    await page.getByPlaceholder("Book #").fill("76");
    await page.getByPlaceholder("Page #").fill("3");
    await page.getByPlaceholder("Line #").fill(lineNum);
    await page.getByPlaceholder("Subject Full Name").fill(subject);
    await page.getByPlaceholder("Celebrant Name").fill(`${QA_PREFIX} Fr. Reyes`);

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/sacraments/registers") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Save Register Entry" }).click(),
    ]);

    const regItem = page.locator("li", { hasText: subject });
    await expect(regItem).toBeVisible();

    // Issue Certificate via Modal
    await regItem.getByRole("button", { name: "Issue Certificate PDF" }).click();
    const issueDialog = page.getByRole("dialog", { name: "Issue Sacramental Certificate" });
    await expect(issueDialog).toBeVisible();
    await issueDialog.locator("#issue-cert-purpose").fill(purpose);

    const [issueRes] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/sacraments/certificates") && r.request().method() === "POST"
      ),
      issueDialog.getByRole("button", { name: "Issue Certificate" }).click(),
    ]);
    expect(issueRes.status()).toBe(201);
    const issuedJson = (await issueRes.json()) as { certificatePdfUrl: string };

    // Verify PDF endpoint returns 200 application/pdf
    const pdfRes = await page.request.get(issuedJson.certificatePdfUrl);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()["content-type"]).toContain("application/pdf");

    await page.reload({ waitUntil: "networkidle" });

    // Attempting to Delete register entry that has issued certificate -> 409 error inside dialog
    allowApiErrors.allow("/api/admin/sacraments/registers/", [409]);
    const reloadedReg = page.locator("li", { hasText: subject }).filter({ hasText: "Issue Certificate PDF" });
    await reloadedReg.getByRole("button", { name: "Delete" }).click();
    const delDialog = page.getByRole("dialog", { name: "Delete Register Entry" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/sacraments/registers/") && r.request().method() === "DELETE"
      ),
      delDialog.getByRole("button", { name: "Confirm Deletion" }).click(),
    ]);
    await expect(delDialog.getByRole("alert")).toContainText(/certificates have been issued/i);
    await delDialog.getByRole("button", { name: "Cancel" }).click();

    // Revoke Certificate Modal (Cancel then Confirm)
    const certItem = page.locator("li", { hasText: subject }).filter({ hasText: "Print PDF" });
    await expect(certItem).toContainText(/Valid/i);

    await certItem.getByRole("button", { name: "Revoke" }).click();
    const revokeDialog = page.getByRole("dialog", { name: /Revoke Sacramental Certificate/i });
    await expect(revokeDialog).toBeVisible();
    await revokeDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(revokeDialog).toBeHidden();

    await certItem.getByRole("button", { name: "Revoke" }).click();
    await revokeDialog.locator("#revoke-cert-reason").fill(`${QA_PREFIX} Clerical correction ${tag}`);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/revoke") && r.request().method() === "POST"),
      revokeDialog.getByRole("button", { name: "Confirm Revocation" }).click(),
    ]);
    await expect(revokeDialog).toBeHidden();

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("li", { hasText: subject }).filter({ hasText: "Print PDF" })).toContainText(
      /Revoked/i
    );

    // UUID 400 validation guards
    allowApiErrors.allow("/api/admin/sacraments/", [400]);
    expect((await page.request.get("/api/admin/sacraments/requests/not-a-uuid")).status()).toBe(400);
    expect((await page.request.get("/api/admin/sacraments/registers/not-a-uuid")).status()).toBe(400);
    expect((await page.request.get("/api/admin/sacraments/certificates/not-a-uuid/pdf")).status()).toBe(400);
  });

  test("5. UI Health — WCAG 2.2 AA (base & open modals) and zero overflow at 1440x900 & 390x844", async ({
    page,
  }) => {
    const tag = makeRunTag();
    const seeded = await seedSacramentalRequest(tag);

    // 1. /admin/sacraments desktop + open Approve modal + mobile
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/admin/sacraments", { waitUntil: "networkidle" });
    await assertNoBlockingA11y(page, "/admin/sacraments desktop");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    const row = page.locator("tr", { hasText: seeded.applicantName });
    await row.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByRole("dialog", { name: /Approve Sacramental Request/i })).toBeVisible();
    await assertNoBlockingA11y(page, "/admin/sacraments Approve modal");
    await page.keyboard.press("Escape");

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoBlockingA11y(page, "/admin/sacraments mobile");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // 2. /admin/sacraments/registers desktop + mobile
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/admin/sacraments/registers", { waitUntil: "networkidle" });
    await assertNoBlockingA11y(page, "/admin/sacraments/registers desktop");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoBlockingA11y(page, "/admin/sacraments/registers mobile");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
