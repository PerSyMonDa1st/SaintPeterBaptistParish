import { test, expect } from "./fixtures/admin-test";
import {
  QA_PREFIX,
  cleanupQaTestRecords,
  closeTestDbPool,
  makeRunTag,
  seedFacilityReservation,
  seedMassIntention,
  seedPendingBankDonationWithProof,
  seedSacramentalRequest,
  seedSyncConflict,
} from "./helpers/db";

const MISSING_TIMEOUT = 2500;

test.describe("Admin Dashboard 25-Entity CRUD Persistence Suite", () => {
  test.afterEach(async () => {
    await cleanupQaTestRecords();
  });

  test.afterAll(async () => {
    await cleanupQaTestRecords();
    await closeTestDbPool();
  });

  test("1. Staff Users — Create, Read (reload), Update, Delete", async ({ page }) => {
    const tag = makeRunTag();
    const email = `qa-test-${tag}@spbp.local`;
    const fullName = `${QA_PREFIX} Staff ${tag}`;

    await page.goto("/admin/staff");
    await page.getByPlaceholder("Email").fill(email);
    await page.getByPlaceholder("Full Name").fill(fullName);
    await page.getByPlaceholder("Password (min 8)").fill("QaTestPass123!");
    await page.locator("form select").selectOption("SECRETARY_STAFF");

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/staff") && r.request().method() === "POST"),
      page.getByRole("button", { name: "Create Staff" }).click(),
    ]);

    await page.reload();
    const row = page.locator("li", { hasText: fullName });
    await expect(row).toBeVisible();
    await expect(row).toContainText(email);

    await expect
      .soft(
        row.getByRole("button", { name: /edit|update|deactivate|toggle/i }),
        "MISSING UI Update/Deactivate control for Staff Users (/admin/staff)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
    await expect
      .soft(
        row.getByRole("button", { name: /delete|remove/i }),
        "MISSING UI Delete control for Staff Users (/admin/staff)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("2. Parish Funds — Create, Read (reload), Update, Delete", async ({ page }) => {
    const tag = makeRunTag();
    const shortCode = `QA${tag.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 8)}`;
    const fundName = `${QA_PREFIX} Fund ${tag}`;

    await page.goto("/admin/giving");
    await expect(page.locator("main form").first().locator("select option")).not.toHaveCount(0);

    await page.getByPlaceholder("Code (YOUTH)").fill(shortCode);
    await page.getByPlaceholder("Fund Name").fill(fundName);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/funds") && r.request().method() === "POST"),
      page.getByRole("button", { name: "Add Fund" }).click(),
    ]);

    await page.reload();
    const fundItem = page.locator("li", { hasText: fundName });
    await expect(fundItem).toBeVisible();
    await expect(fundItem).toContainText(shortCode);

    await expect
      .soft(
        fundItem.getByRole("button", { name: /edit|update|deactivate|toggle/i }),
        "MISSING UI Update/Deactivate control for Parish Funds (/admin/giving)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
    await expect
      .soft(
        fundItem.getByRole("button", { name: /delete|remove/i }),
        "MISSING UI Delete control for Parish Funds (/admin/giving)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("3. Donations — Walk-in Create, Bank Verify Update, Proof Viewer & Delete", async ({ page }) => {
    const tag = makeRunTag();
    const walkInDonor = `${QA_PREFIX} Donor ${tag}`;
    const seeded = await seedPendingBankDonationWithProof(tag);

    await page.goto("/admin/giving");
    await expect(page.locator("main form").first().locator("select option")).not.toHaveCount(0);

    await page.getByPlaceholder("Donor Full Name").fill(walkInDonor);
    await page.getByPlaceholder("Amount (PHP)").fill("250");

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/donations/walk-in") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: /Record & Issue OR/i }).click(),
    ]);
    await expect(page.getByText(/Issued OR:/i)).toBeVisible();

    await page.reload();
    const walkInRow = page.locator("tr", { hasText: walkInDonor });
    await expect(walkInRow).toBeVisible();

    const bankRow = page.locator("tr", { hasText: seeded.donorName });
    await expect(bankRow).toBeVisible();
    await expect
      .soft(
        bankRow.locator('a[href*="/api/admin/documents/"]'),
        "MISSING Bank Proof attachment download link in Donations table (/admin/giving)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });

    await bankRow.getByRole("button", { name: "Verify" }).click();
    const verifyDialog = page.getByRole("dialog", { name: /Confirm Bank Transfer Verification/i });
    await expect(verifyDialog).toBeVisible();
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/donations/${seeded.donationId}/verify`) && r.request().method() === "POST"
      ),
      verifyDialog.getByRole("button", { name: "Confirm Verification" }).click(),
    ]);

    await page.reload();
    const updatedBankRow = page.locator("tr", { hasText: seeded.donorName });
    await expect(updatedBankRow).toContainText(/Confirmed/i);

    await expect
      .soft(
        updatedBankRow.getByRole("button", { name: /delete|void|remove/i }),
        "MISSING UI Delete/Void control for Donations in /admin/giving"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("4. Pledges — Admin UI CRUD Controls", async ({ page }) => {
    await page.goto("/admin/giving");
    await page.reload();

    await expect
      .soft(
        page.getByRole("heading", { level: 2, name: /pledges/i }),
        "MISSING Admin UI Pledges management section (C/R/U/D all MISSING)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("5. Mass Offertory Counts — Create, Read (reload), Update, Delete", async ({ page }) => {
    const tag = makeRunTag();
    const massLabel = `${QA_PREFIX} Offertory ${tag}`;
    const witness = `${QA_PREFIX} Witness ${tag}`;

    await page.goto("/admin/offertory");
    await expect(page.locator("form select option")).not.toHaveCount(0);

    await page.getByPlaceholder("Mass label").fill(massLabel);
    await page.getByPlaceholder("Second Counter / Witness").fill(witness);

    const hundredInput = page
      .locator("label")
      .filter({ has: page.locator("span", { hasText: /^PHP 100$/ }) })
      .locator("input");
    await hundredInput.fill("2");

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/offertory-counts") && r.request().method() === "POST"),
      page.getByRole("button", { name: "Post Offertory Count" }).click(),
    ]);
    await expect(page.getByText(/Recorded PHP 200\.00 to financial ledger\./i)).toBeVisible();

    await page.reload();
    const item = page.locator("li", { hasText: massLabel });
    await expect(item).toBeVisible();
    await expect(item).toContainText("PHP 200.00");

    await expect
      .soft(
        item.getByRole("button", { name: /deposit|edit|update/i }),
        "MISSING UI Update/Mark Deposited control for Mass Offertory Counts (/admin/offertory)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
    await expect
      .soft(
        item.getByRole("button", { name: /delete|void|remove/i }),
        "MISSING UI Void/Delete control for Mass Offertory Counts (/admin/offertory)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("6. Official Receipts & Receipt Voids — Create (indirect), Read (reload), Void (reload), Delete", async ({ page }) => {
    const tag = makeRunTag();
    const payerName = `${QA_PREFIX} OR Payer ${tag}`;

    await page.goto("/admin/giving");
    await expect(page.locator("main form").first().locator("select option")).not.toHaveCount(0);

    await page.getByPlaceholder("Donor Full Name").fill(payerName);
    await page.getByPlaceholder("Amount (PHP)").fill("300");

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/donations/walk-in") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: /Record & Issue OR/i }).click(),
    ]);

    const issuedBanner = page.locator("div", { hasText: /Issued OR:/i }).filter({ hasText: "Print PDF Receipt" }).first();
    await expect(issuedBanner).toBeVisible();
    const orNumber = (await issuedBanner.locator("span.font-mono").innerText()).trim();

    await page.goto("/admin/finance");
    await page.reload();

    const orRow = page.locator("tr", { hasText: orNumber }).filter({ has: page.getByRole("link", { name: "PDF" }) });
    await expect(orRow).toBeVisible();
    await expect(orRow).toContainText(/Issued/i);
    await expect(orRow.getByRole("link", { name: "PDF" })).toBeVisible();

    await orRow.getByRole("button", { name: "Void" }).click();
    const voidDialog = page.getByRole("dialog", { name: /Void Official Receipt/i });
    await expect(voidDialog).toBeVisible();
    await voidDialog.locator("#void-receipt-reason").fill(`${QA_PREFIX} Void reason ${tag}`);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/void") && r.request().method() === "POST"),
      voidDialog.getByRole("button", { name: "Confirm Void" }).click(),
    ]);
    await expect(voidDialog).toBeHidden();

    await page.reload();
    const voidedRow = page.locator("tr", { hasText: orNumber }).filter({ has: page.getByRole("link", { name: "PDF" }) });
    await expect(voidedRow).toContainText(/Voided/i);

    await expect
      .soft(
        page.getByRole("button", { name: /issue.*receipt|create.*or/i }),
        "MISSING standalone Official Receipt creation UI for sacrament/facility/mass fees (/admin/finance)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("7. Ledger Entries / Expenses — Create, Read (reload), Update, Delete", async ({ page }) => {
    const tag = makeRunTag();
    const expDesc = `${QA_PREFIX} Expense ${tag}`;

    await page.goto("/admin/finance");
    await expect(page.locator("form select").first().locator("option")).not.toHaveCount(0);

    await page.getByPlaceholder("Category (UTILITIES)").fill("UTILITIES");
    await page.getByPlaceholder("Amount (PHP)").fill("150");
    await page.getByPlaceholder("Description").fill(expDesc);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/ledger/expenses") && r.request().method() === "POST"),
      page.getByRole("button", { name: "Post Expense" }).click(),
    ]);

    await page.reload();
    const expRow = page.locator("tr", { hasText: expDesc });
    await expect
      .soft(
        expRow,
        "MISSING UI Ledger Entries / Expenses table (GET /api/admin/ledger/expenses discards `entries`)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
    await expect
      .soft(
        expRow.getByRole("button", { name: /adjust|reverse|edit/i }),
        "MISSING UI Ledger adjustment/reversal control (/admin/finance)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("8. Sacramental Requests — Walk-in Create, Read (reload), Update (reload), Delete", async ({ page }) => {
    const tag = makeRunTag();
    const seeded = await seedSacramentalRequest(tag);

    await page.goto("/admin/sacraments");
    await expect
      .soft(
        page.getByRole("button", { name: /create|new.*request|add.*request/i }),
        "MISSING UI walk-in Sacramental Request creation form (/admin/sacraments)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });

    await page.reload();
    const row = page.locator("tr", { hasText: seeded.applicantName });
    await expect(row).toBeVisible();

    await expect
      .soft(
        row.locator("select[name*='venue'], select[aria-label*='venue' i]"),
        "MISSING venueId/celebrantId selector on Sacramental Request row (bypasses GiST exclusion lock)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });

    await row.getByRole("button", { name: "Approve" }).click();
    const approveDialog = page.getByRole("dialog", { name: /Approve Sacramental Request/i });
    await expect(approveDialog).toBeVisible();
    await approveDialog.locator("#approve-date").fill("2027-06-15");
    await approveDialog.locator("#approve-start").fill("10:00");
    await approveDialog.locator("#approve-end").fill("11:00");

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/sacraments/requests/${seeded.id}`) && r.request().method() === "PATCH"
      ),
      approveDialog.getByRole("button", { name: "Confirm Approval" }).click(),
    ]);
    await expect(approveDialog).toBeHidden();

    await page.reload();
    const updatedRow = page.locator("tr", { hasText: seeded.applicantName });
    await expect(updatedRow).toContainText(/Approved/i);

    await expect
      .soft(
        updatedRow.getByRole("button", { name: /complete/i }),
        "MISSING UI Complete action button for Sacramental Requests (/admin/sacraments)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
    await expect
      .soft(
        updatedRow.getByRole("button", { name: /delete|remove/i }),
        "MISSING UI Delete control for Sacramental Requests (/admin/sacraments)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("9. Sacramental Registers — Create, Read (reload), Update, Delete", async ({ page }) => {
    const tag = makeRunTag();
    const lineNum = `${Math.floor(100000 + Math.random() * 900000)}`;
    const subject = `${QA_PREFIX} Register ${tag}`;

    await page.goto("/admin/sacraments/registers");
    await page.getByPlaceholder("Book #").fill("99");
    await page.getByPlaceholder("Page #").fill("1");
    await page.getByPlaceholder("Line #").fill(lineNum);
    await page.getByPlaceholder("Subject Full Name").fill(subject);
    await page.getByPlaceholder("Celebrant Name").fill(`${QA_PREFIX} Fr. Test`);

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/sacraments/registers") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Save Register Entry" }).click(),
    ]);

    await page.reload();
    const item = page.locator("li", { hasText: subject });
    await expect(item).toBeVisible();

    await expect
      .soft(
        item.getByRole("button", { name: /edit|update/i }),
        "MISSING UI Update/Edit control for Sacramental Registers (/admin/sacraments/registers)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
    await expect
      .soft(
        item.getByRole("button", { name: /delete|remove/i }),
        "MISSING UI Delete control for Sacramental Registers (/admin/sacraments/registers)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("10. Sacramental Certificates — Issue Create, Read (reload), Revoke Update, Delete", async ({ page }) => {
    const tag = makeRunTag();
    const lineNum = `${Math.floor(100000 + Math.random() * 900000)}`;
    const subject = `${QA_PREFIX} Cert Subject ${tag}`;
    const purpose = `${QA_PREFIX} Cert Purpose ${tag}`;

    await page.goto("/admin/sacraments/registers");
    await page.getByPlaceholder("Book #").fill("98");
    await page.getByPlaceholder("Page #").fill("1");
    await page.getByPlaceholder("Line #").fill(lineNum);
    await page.getByPlaceholder("Subject Full Name").fill(subject);
    await page.getByPlaceholder("Celebrant Name").fill(`${QA_PREFIX} Fr. Test`);

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/sacraments/registers") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Save Register Entry" }).click(),
    ]);

    const regItem = page.locator("li", { hasText: subject });
    await expect(regItem).toBeVisible();

    await regItem.getByRole("button", { name: "Issue Certificate PDF" }).click();
    const issueDialog = page.getByRole("dialog", { name: /Issue Sacramental Certificate/i });
    await expect(issueDialog).toBeVisible();
    await issueDialog.locator("#issue-cert-purpose").fill(purpose);

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/sacraments/certificates") && r.request().method() === "POST"
      ),
      issueDialog.getByRole("button", { name: "Issue Certificate" }).click(),
    ]);
    await expect(issueDialog).toBeHidden();

    await page.reload();
    const certItem = page.locator("li", { hasText: subject }).filter({ hasText: "Print PDF" });
    await expect(certItem).toBeVisible();
    await expect(certItem).toContainText(/Valid/i);

    await certItem.getByRole("button", { name: "Revoke" }).click();
    const revokeDialog = page.getByRole("dialog", { name: /Revoke Sacramental Certificate/i });
    await expect(revokeDialog).toBeVisible();
    await revokeDialog.locator("#revoke-cert-reason").fill(`${QA_PREFIX} Revoke reason ${tag}`);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/revoke") && r.request().method() === "POST"),
      revokeDialog.getByRole("button", { name: "Confirm Revocation" }).click(),
    ]);
    await expect(revokeDialog).toBeHidden();

    await page.reload();
    const revokedItem = page.locator("li", { hasText: subject }).filter({ hasText: "Print PDF" });
    await expect(revokedItem).toContainText(/Revoked/i);

    await expect
      .soft(
        revokedItem.getByRole("button", { name: /delete|remove/i }),
        "MISSING UI Delete control for Sacramental Certificates (immutable by trigger)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("11. Mass Schedules — Admin UI CRUD Controls", async ({ page }) => {
    await page.goto("/admin/masses");
    await page.reload();

    await expect
      .soft(
        page.getByRole("heading", { level: 2, name: /mass schedules/i }),
        "MISSING Admin UI Mass Schedules section (AdminMassesPage discards `schedules` from API)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("12. Mass Intentions — Walk-in Create, Read (reload), Confirm Update, Delete", async ({ page }) => {
    const tag = makeRunTag();
    const seeded = await seedMassIntention(tag);

    await page.goto("/admin/masses");
    await expect
      .soft(
        page.getByRole("button", { name: /add.*intention|create.*intention/i }),
        "MISSING UI walk-in Mass Intention creation form (/admin/masses)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });

    await page.reload();
    const row = page.locator("tr", { hasText: seeded.offeredFor });
    await expect(row).toBeVisible();

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/masses/intentions/${seeded.id}`) && r.request().method() === "PATCH"
      ),
      row.getByRole("button", { name: "Confirm" }).click(),
    ]);

    await page.reload();
    const updatedRow = page.locator("tr", { hasText: seeded.offeredFor });
    await expect(updatedRow).toContainText(/Confirmed/i);

    await expect
      .soft(
        updatedRow.getByRole("button", { name: /offered|mark offered/i }),
        "MISSING UI Offered status button for Mass Intentions (/admin/masses)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
    await expect
      .soft(
        updatedRow.getByRole("button", { name: /delete|remove/i }),
        "MISSING UI Delete control for Mass Intentions (/admin/masses)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("13. Livestream Sessions — Create, Read (reload), Status Update (reload), Full Edit & Delete", async ({ page }) => {
    const tag = makeRunTag();
    const title = `${QA_PREFIX} Stream ${tag}`;

    await page.goto("/admin/livestreams");
    await page.getByPlaceholder("Mass Title (e.g. Sunday 9AM Mass)").fill(title);
    await page.locator("form select").first().selectOption("YOUTUBE");
    await page.getByPlaceholder("https://www.youtube.com/watch?v=...").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    await page.getByPlaceholder("Celebrant Name (optional)").fill(`${QA_PREFIX} Fr. Live`);
    await page.locator("form select").nth(1).selectOption("SCHEDULED");

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/livestreams") && r.request().method() === "POST"),
      page.getByRole("button", { name: "Publish Stream" }).click(),
    ]);

    await page.reload();
    const item = page.locator("li", { hasText: title });
    await expect(item).toBeVisible();
    await expect(item).toContainText(/Scheduled/i);

    await item.getByRole("button", { name: "Archive" }).click();
    const archiveDialog = page.getByRole("dialog", { name: "Archive Livestream Session" });
    await expect(archiveDialog).toBeVisible();

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/livestreams/") && r.request().method() === "PATCH"),
      archiveDialog.getByRole("button", { name: "Confirm Archive" }).click(),
    ]);
    await expect(archiveDialog).toBeHidden();

    await page.reload();
    const archivedItem = page.locator("li", { hasText: title });
    await expect(archivedItem).toContainText(/Archived/i);

    await expect
      .soft(
        archivedItem.getByRole("button", { name: /edit|update/i }),
        "MISSING UI full Edit control for Livestream Sessions (/admin/livestreams)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
    await expect
      .soft(
        archivedItem.getByRole("button", { name: /delete|remove/i }),
        "MISSING UI Delete control for Livestream Sessions (/admin/livestreams)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("14. Parish Blog Posts — Create, Read (reload), Publish Update (reload), Content Edit & Delete", async ({ page }) => {
    const tag = makeRunTag();
    const title = `${QA_PREFIX} Blog ${tag}`;

    await page.goto("/admin/blogs");
    await page.locator("#blog-title").fill(title);
    await page.locator("#blog-status").selectOption("DRAFT");
    await page.locator("#blog-excerpt").fill(`${QA_PREFIX} Excerpt for blog persistence test ${tag}.`);
    await page.locator("#blog-content").fill(`${QA_PREFIX} Full body content for blog persistence verification ${tag}.`);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/blogs") && r.request().method() === "POST"),
      page.getByRole("button", { name: "Save Draft" }).click(),
    ]);

    await page.reload();
    const row = page.locator("tr", { hasText: title });
    await expect(row).toBeVisible();
    await expect(row).toContainText(/Draft/i);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/blogs/") && r.request().method() === "PATCH"),
      row.getByRole("button", { name: "Publish" }).click(),
    ]);

    await page.reload();
    const publishedRow = page.locator("tr", { hasText: title });
    await expect(publishedRow).toContainText(/Published/i);

    await expect
      .soft(
        publishedRow.getByRole("button", { name: /edit/i }),
        "MISSING UI content Edit form/button for Blog Posts (/admin/blogs)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
    await expect
      .soft(
        publishedRow.getByRole("button", { name: /delete|remove/i }),
        "MISSING UI Delete control for Blog Posts (/admin/blogs)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("15. Facilities / Venues — Admin UI CRUD Controls", async ({ page }) => {
    await page.goto("/admin/facilities");
    await page.reload();

    await expect
      .soft(
        page.getByRole("heading", { level: 2, name: /facilities|venues/i }).filter({ hasNotText: /Queue/i }),
        "MISSING Admin UI Facilities/Venues management section (AdminFacilitiesPage discards `facilities`)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("16. Facility Reservations — Walk-in Create, Read (reload), Approve Update (reload), Delete", async ({ page }) => {
    const tag = makeRunTag();
    const seeded = await seedFacilityReservation(tag);

    await page.goto("/admin/facilities");
    await expect
      .soft(
        page.getByRole("button", { name: /create.*reservation|new.*reservation/i }),
        "MISSING UI walk-in Facility Reservation creation form (/admin/facilities)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });

    await page.reload();
    const row = page.locator("tr", { hasText: seeded.requesterName });
    await expect(row).toBeVisible();

    await expect
      .soft(
        row,
        "MISSING Facility Name & Requested Slot columns in Facility Reservations table (/admin/facilities)"
      )
      .toContainText(/Parish Hall/i, { timeout: MISSING_TIMEOUT });

    await row.getByRole("button", { name: "Approve" }).click();
    const approveDialog = page.getByRole("dialog", { name: /Approve Facility Reservation/i });
    await expect(approveDialog).toBeVisible();

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/facilities/reservations/${seeded.id}`) && r.request().method() === "PATCH"
      ),
      approveDialog.getByRole("button", { name: "Confirm Approval" }).click(),
    ]);
    await expect(approveDialog).toBeHidden();

    await page.reload();
    const updatedRow = page.locator("tr", { hasText: seeded.requesterName });
    await expect(updatedRow).toContainText(/Approved/i);

    await expect
      .soft(
        updatedRow.getByRole("button", { name: /delete|remove/i }),
        "MISSING UI Delete control for Facility Reservations (/admin/facilities)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("17. Parish Events — Create, Read (reload), Update, Delete", async ({ page }) => {
    const tag = makeRunTag();
    const title = `${QA_PREFIX} Event ${tag}`;

    await page.goto("/admin/facilities");
    await page.getByPlaceholder("Event Title").fill(title);
    await page.getByPlaceholder("Description").fill(`${QA_PREFIX} Event description ${tag}`);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/events") && r.request().method() === "POST"),
      page.getByRole("button", { name: "Publish Event" }).click(),
    ]);

    await page.reload();
    await expect
      .soft(
        page.getByText(title),
        "MISSING UI Read/List of Parish Events in /admin/facilities (GET /api/admin/events never called)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
    await expect
      .soft(
        page.locator("li", { hasText: title }).getByRole("button", { name: /delete.*event/i }),
        "MISSING UI Update/Delete controls for Parish Events (/admin/facilities)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("18. Families — Create, Read (reload), Update, Delete", async ({ page }) => {
    const tag = makeRunTag();
    const familyName = `${QA_PREFIX} Family ${tag}`;

    await page.goto("/admin/registry");
    await page.getByPlaceholder("Family Household Name (optional)").fill(familyName);
    await page.getByPlaceholder("First Name").fill(`${QA_PREFIX} Juan`);
    await page.getByPlaceholder("Last Name").fill(`DelaCruz${tag}`);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/registry/families") && r.request().method() === "POST"),
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/registry/parishioners") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Save Parishioner" }).click(),
    ]);

    await page.reload();
    const familyItem = page.locator("li", { hasText: familyName });
    await expect
      .soft(
        familyItem,
        "MISSING UI Read/List for Families in /admin/registry (GET /api/admin/registry/families never called)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
    await expect
      .soft(
        familyItem.getByRole("button", { name: /delete.*family/i }),
        "MISSING UI Update/Delete controls for Families (/admin/registry)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("19. Parishioners — Create, Read (reload), Update, Delete", async ({ page }) => {
    const tag = makeRunTag();
    const firstName = `${QA_PREFIX} First${tag}`;
    const lastName = `Last${tag}`;

    await page.goto("/admin/registry");
    await page.getByPlaceholder("First Name").fill(firstName);
    await page.getByPlaceholder("Last Name").fill(lastName);

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/registry/parishioners") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Save Parishioner" }).click(),
    ]);

    await page.reload();
    const item = page.locator("li", { hasText: `${lastName}, ${firstName}` });
    await expect(item).toBeVisible();

    await expect
      .soft(
        item.getByRole("button", { name: /edit|update/i }),
        "MISSING UI Update/Edit control for Parishioners (/admin/registry)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
    await expect
      .soft(
        item.getByRole("button", { name: /delete|deactivate|remove/i }),
        "MISSING UI Delete control for Parishioners (/admin/registry)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("20. Ministries — Create, Read (reload), Update, Delete", async ({ page }) => {
    const tag = makeRunTag();
    const ministryName = `${QA_PREFIX} Ministry ${tag}`;

    await page.goto("/admin/registry");
    await page.getByPlaceholder("Ministry Name").fill(ministryName);

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/registry/ministries") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Add Ministry" }).click(),
    ]);

    await page.reload();
    const item = page.locator("li", { hasText: ministryName });
    await expect(item).toBeVisible();

    await expect
      .soft(
        item.getByRole("button", { name: /edit|update/i }),
        "MISSING UI Update/Edit control for Ministries (/admin/registry)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
    await expect
      .soft(
        item.getByRole("button", { name: /delete|deactivate|remove/i }),
        "MISSING UI Delete control for Ministries (/admin/registry)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("21. Ministry Memberships — Admin UI CRUD Controls", async ({ page }) => {
    await page.goto("/admin/registry");
    await page.reload();

    await expect
      .soft(
        page.getByRole("heading", { name: /memberships|roster|assign/i }),
        "MISSING Admin UI Ministry Memberships management (AdminRegistryPage discards `memberships`)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("22. Document Attachments — Admin Upload, Bank Proof Read, Update, Delete", async ({ page }) => {
    const tag = makeRunTag();
    const seeded = await seedPendingBankDonationWithProof(tag);

    await page.goto("/admin/giving");
    await page.reload();

    const bankRow = page.locator("tr", { hasText: seeded.donorName });
    await expect(bankRow).toBeVisible();

    await expect
      .soft(
        bankRow.locator('a[href*="/api/admin/documents/"]'),
        "MISSING UI Read/Download link for bank transfer Document Attachments (/admin/giving)"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
    await expect
      .soft(
        page.locator('input[type="file"]'),
        "MISSING Admin UI Document Attachment upload control"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });

  test("23. Audit Logs — Read Persistence After Audited Action", async ({ page }) => {
    const tag = makeRunTag();
    const title = `${QA_PREFIX} AuditCheck ${tag}`;

    await page.goto("/admin/blogs");
    await page.locator("#blog-title").fill(title);
    await page.locator("#blog-status").selectOption("DRAFT");
    await page.locator("#blog-excerpt").fill(`${QA_PREFIX} Excerpt for audit check ${tag}.`);
    await page.locator("#blog-content").fill(`${QA_PREFIX} Body content for audit check ${tag}.`);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/blogs") && r.request().method() === "POST"),
      page.getByRole("button", { name: "Save Draft" }).click(),
    ]);

    await page.goto("/admin/audit");
    await page.reload();

    const auditRow = page.locator("tr", { hasText: "BLOG_POST_CREATED" }).first();
    await expect(auditRow).toBeVisible();
  });

  test("24. Sync Conflicts & Checkpoints — Read (reload), Snapshot Diff, Resolve Update, Delete", async ({ page }) => {
    const tag = makeRunTag();
    const seeded = await seedSyncConflict(tag);

    await page.goto("/admin/sync");
    await page.reload();

    const conflictItem = page.locator("li", { hasText: "facility_reservations" }).first();
    await expect(conflictItem).toBeVisible();

    await expect
      .soft(
        conflictItem,
        "MISSING Sync Conflict local/remote snapshot diff view before resolving (/admin/sync)"
      )
      .toContainText(QA_PREFIX, { timeout: MISSING_TIMEOUT });

    await conflictItem.getByRole("button", { name: "Mark Reviewed" }).click();
    const resolveDialog = page.getByRole("dialog", { name: /Mark Sync Conflict/i });
    await expect(resolveDialog).toBeVisible();

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/sync/conflicts/${seeded.id}/resolve`) && r.request().method() === "POST"
      ),
      resolveDialog.getByRole("button", { name: "Confirm Reviewed" }).click(),
    ]);
    await expect(resolveDialog).toBeHidden();

    await page.reload();
    await expect(page.getByText("No unresolved synchronization conflicts.")).toBeVisible();
  });

  test("25. Notification Outbox — Admin UI Visibility & Retry Controls", async ({ page }) => {
    await page.goto("/admin/sync");
    await page.reload();

    await expect
      .soft(
        page.getByRole("heading", { name: /notification outbox|failed notifications/i }),
        "MISSING Admin UI Notification Outbox viewer & retry panel"
      )
      .toBeVisible({ timeout: MISSING_TIMEOUT });
  });
});
