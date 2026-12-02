import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./e2e/fixtures/admin-test";
import {
  QA_PREFIX,
  SEED_IDS,
  cleanupQaTestRecords,
  closeTestDbPool,
  makeRunTag,
  seedFacilityReservation,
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

test.describe("Facilities, Reservations & Parish Events (/admin/facilities) — Full CRUD, RBAC & UI Health", () => {
  test.afterEach(async () => {
    await cleanupQaTestRecords();
  });

  test.afterAll(async () => {
    await cleanupQaTestRecords();
    await closeTestDbPool();
  });

  test("1. Parish Facilities — Full CRUD Persistence, Toggle Modal, Delete Modal & 409 Referenced Guard", async ({
    page,
    allowApiErrors,
  }) => {
    const tag = makeRunTag();
    const name = `${QA_PREFIX} Pavilion ${tag}`;
    const updatedName = `${QA_PREFIX} Pavilion Hall ${tag}`;

    await page.goto("/admin/facilities", { waitUntil: "networkidle" });

    // Create Facility
    await page.locator("#fac-name").fill(name);
    await page.locator("#fac-capacity").fill("120");
    await page.locator("#fac-fee").fill("1500");

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/facilities") && r.request().method() === "POST"),
      page.getByRole("button", { name: "Add Facility" }).click(),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    const item = page.locator("li", { hasText: name });
    await expect(item).toBeVisible();
    await expect(item).toContainText("120 seats");
    await expect(item).toContainText("1,500.00");

    // Edit Modal -> Reload
    await item.getByRole("button", { name: "Edit" }).click();
    const editDialog = page.getByRole("dialog", { name: "Edit Facility" });
    await expect(editDialog).toBeVisible();
    await editDialog.locator("#edit-fac-name").fill(updatedName);
    await editDialog.locator("#edit-fac-capacity").fill("180");

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/facilities/") && r.request().method() === "PATCH"
      ),
      editDialog.getByRole("button", { name: "Save Facility" }).click(),
    ]);
    await expect(editDialog).toBeHidden();

    await page.reload({ waitUntil: "networkidle" });
    const updatedItem = page.locator("li", { hasText: updatedName });
    await expect(updatedItem).toBeVisible();
    await expect(updatedItem).toContainText("180 seats");

    // Disable -> Enable Confirmation Modals
    await updatedItem.getByRole("button", { name: "Disable" }).click();
    const disableDialog = page.getByRole("dialog", { name: "Deactivate Facility" });
    await expect(disableDialog).toBeVisible();
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/facilities/") && r.request().method() === "PATCH"
      ),
      disableDialog.getByRole("button", { name: "Confirm Deactivation" }).click(),
    ]);
    await expect(updatedItem).toContainText(/Inactive/i);

    await updatedItem.getByRole("button", { name: "Enable" }).click();
    const enableDialog = page.getByRole("dialog", { name: "Activate Facility" });
    await expect(enableDialog).toBeVisible();
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/facilities/") && r.request().method() === "PATCH"
      ),
      enableDialog.getByRole("button", { name: "Confirm Activation" }).click(),
    ]);
    await expect(updatedItem).toContainText(/Active/i);

    // Referenced facility (Parish Hall) delete returns 409 in ConfirmDialog
    await seedFacilityReservation(tag);
    allowApiErrors.allow(`/api/admin/facilities/${SEED_IDS.PARISH_HALL_ID}`, [409]);
    const hallItem = page.locator("li", { hasText: "Parish Hall" }).filter({ hasText: "Disable" });
    await hallItem.getByRole("button", { name: "Delete" }).click();
    const hallDelDialog = page.getByRole("dialog", { name: "Delete Facility" });
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes(`/api/admin/facilities/${SEED_IDS.PARISH_HALL_ID}`) &&
          r.request().method() === "DELETE"
      ),
      hallDelDialog.getByRole("button", { name: "Confirm Deletion" }).click(),
    ]);
    await expect(hallDelDialog.getByRole("alert")).toContainText(/referenced/i);
    await hallDelDialog.getByRole("button", { name: "Cancel" }).click();

    // Delete unreferenced QA facility -> Reload -> Gone
    await updatedItem.getByRole("button", { name: "Delete" }).click();
    const delDialog = page.getByRole("dialog", { name: "Delete Facility" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/facilities/") && r.request().method() === "DELETE"
      ),
      delDialog.getByRole("button", { name: "Confirm Deletion" }).click(),
    ]);
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("li", { hasText: updatedName })).toHaveCount(0);
  });

  test("2. Parish Events — Create, Read (reload), Edit Modal, Delete Modal & Time Validation", async ({
    page,
    allowApiErrors,
  }) => {
    const tag = makeRunTag();
    const title = `${QA_PREFIX} Parish Assembly ${tag}`;
    const updatedTitle = `${QA_PREFIX} Parish Assembly Updated ${tag}`;

    await page.goto("/admin/facilities", { waitUntil: "networkidle" });
    await expect(page.locator("#event-facility option")).not.toHaveCount(0);

    await page.getByPlaceholder("Event Title").fill(title);
    await page.locator("#event-date").fill("2028-06-18");
    await page.locator("#event-start").fill("08:30");
    await page.locator("#event-end").fill("11:30");
    await page.locator("#event-facility").selectOption(SEED_IDS.PARISH_HALL_ID);
    await page.getByPlaceholder("Description").fill(`${QA_PREFIX} Assembly agenda ${tag}`);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/events") && r.request().method() === "POST"),
      page.getByRole("button", { name: "Publish Event" }).click(),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    const evItem = page.locator("li", { hasText: title });
    await expect(evItem).toBeVisible();
    await expect(evItem).toContainText("2028-06-18 · 08:30–11:30 PHT");
    await expect(evItem).toContainText("Parish Hall");

    // Edit Event modal -> Update -> Reload
    await evItem.getByRole("button", { name: /Edit Event/i }).click();
    const editDialog = page.getByRole("dialog", { name: "Edit Parish Event" });
    await expect(editDialog).toBeVisible();
    await editDialog.locator("#edit-ev-title").fill(updatedTitle);
    await editDialog.locator("#edit-ev-end").fill("12:00");

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/events/") && r.request().method() === "PATCH"),
      editDialog.getByRole("button", { name: "Save Event" }).click(),
    ]);
    await expect(editDialog).toBeHidden();

    await page.reload({ waitUntil: "networkidle" });
    const updatedItem = page.locator("li", { hasText: updatedTitle });
    await expect(updatedItem).toBeVisible();
    await expect(updatedItem).toContainText("08:30–12:00 PHT");

    // Invalid endsAt <= startsAt API check
    allowApiErrors.allow("/api/admin/events", [400]);
    const badEventRes = await page.request.post("/api/admin/events", {
      data: {
        title: `${QA_PREFIX} BadTime`,
        description: "Invalid end time",
        startsAt: "2028-06-18T10:00:00.000Z",
        endsAt: "2028-06-18T09:00:00.000Z",
        isPublic: true,
      },
    });
    expect(badEventRes.status()).toBe(400);

    // Delete Event via ConfirmDialog -> Reload -> Gone
    await updatedItem.getByRole("button", { name: /Delete Event/i }).click();
    const delDialog = page.getByRole("dialog", { name: "Delete Parish Event" });
    await expect(delDialog).toBeVisible();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/events/") && r.request().method() === "DELETE"),
      delDialog.getByRole("button", { name: "Confirm Deletion" }).click(),
    ]);
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("li", { hasText: updatedTitle })).toHaveCount(0);
  });

  test("3. Facility Reservations — Walk-In Create, GiST Overlap 409, Approve/Complete/Decline/Delete Modals", async ({
    page,
    allowApiErrors,
  }) => {
    const tag = makeRunTag();
    const requesterName = `${QA_PREFIX} WalkIn Res ${tag}`;
    const overlapping = await seedFacilityReservation(tag);

    await page.goto("/admin/facilities", { waitUntil: "networkidle" });
    await expect(page.locator("#res-facility option")).not.toHaveCount(0);

    // Create walk-in reservation at the same date/time as seeded (2027-08-15 09:00-11:00 PHT on Parish Hall)
    await page.locator("#res-facility").selectOption(SEED_IDS.PARISH_HALL_ID);
    await page.locator("#res-requester").fill(requesterName);
    await page.locator("#res-phone").fill("+63 917 888 0909");
    await page.locator("#res-date").fill("2027-08-15");
    await page.locator("#res-start").fill("09:00");
    await page.locator("#res-end").fill("11:00");
    await page.locator("#res-purpose").fill(`${QA_PREFIX} Choir rehearsal ${tag}`);

    const [createRes] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/facilities/reservations") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Create Reservation" }).click(),
    ]);
    expect(createRes.status()).toBe(201);
    const createdId = ((await createRes.json()) as { reservation: { id: string } }).reservation.id;

    await page.reload({ waitUntil: "networkidle" });
    const row1 = page.locator("tr", { hasText: requesterName });
    await expect(row1).toBeVisible();
    await expect(row1).toContainText("Parish Hall");
    await expect(row1).toContainText("2027-08-15 · 09:00–11:00 PHT");

    // Approve row1 via modal
    await row1.getByRole("button", { name: "Approve" }).click();
    const approveDialog1 = page.getByRole("dialog", { name: /Approve Facility Reservation/i });
    await expect(approveDialog1).toBeVisible();
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/facilities/reservations/${createdId}`) && r.request().method() === "PATCH"
      ),
      approveDialog1.getByRole("button", { name: "Confirm Approval" }).click(),
    ]);
    await expect(approveDialog1).toBeHidden();

    // Attempt to approve overlapping seeded reservation -> 409 error inside modal
    allowApiErrors.allow(`/api/admin/facilities/reservations/${overlapping.id}`, [409]);
    const row2 = page.locator("tr", { hasText: overlapping.requesterName });
    await row2.getByRole("button", { name: "Approve" }).click();
    const approveDialog2 = page.getByRole("dialog", { name: /Approve Facility Reservation/i });
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes(`/api/admin/facilities/reservations/${overlapping.id}`) &&
          r.request().method() === "PATCH" &&
          r.status() === 409
      ),
      approveDialog2.getByRole("button", { name: "Confirm Approval" }).click(),
    ]);
    await expect(approveDialog2.getByRole("alert")).toContainText(/Schedule conflict/i);
    await approveDialog2.getByRole("button", { name: "Cancel" }).click();

    // Complete row1 -> verify terminal 409 guard on PATCH & DELETE
    await row1.getByRole("button", { name: "Complete" }).click();
    const completeDialog = page.getByRole("dialog", { name: "Mark Reservation Completed" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/facilities/reservations/${createdId}`) && r.request().method() === "PATCH"
      ),
      completeDialog.getByRole("button", { name: "Confirm Completion" }).click(),
    ]);
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("tr", { hasText: requesterName })).toContainText(/Completed/i);

    allowApiErrors.allow(`/api/admin/facilities/reservations/${createdId}`, [409]);
    expect(
      (
        await page.request.patch(`/api/admin/facilities/reservations/${createdId}`, {
          data: { status: "CANCELLED" },
        })
      ).status()
    ).toBe(409);
    expect((await page.request.delete(`/api/admin/facilities/reservations/${createdId}`)).status()).toBe(409);

    // Decline then Delete row2 via confirmation modals -> Reload -> Gone
    const refreshedRow2 = page.locator("tr", { hasText: overlapping.requesterName });
    await refreshedRow2.getByRole("button", { name: "Decline" }).click();
    const declineDialog = page.getByRole("dialog", { name: "Decline Facility Reservation" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/facilities/reservations/${overlapping.id}`) && r.request().method() === "PATCH"
      ),
      declineDialog.getByRole("button", { name: "Confirm Decline" }).click(),
    ]);

    await refreshedRow2.getByRole("button", { name: "Delete" }).click();
    const delDialog = page.getByRole("dialog", { name: "Delete Facility Reservation" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/facilities/reservations/${overlapping.id}`) && r.request().method() === "DELETE"
      ),
      delDialog.getByRole("button", { name: "Confirm Deletion" }).click(),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("tr", { hasText: overlapping.requesterName })).toHaveCount(0);
  });

  test("4. RBAC MINISTRY_LEAD — Can request own-ministry reservation (201) but cannot approve/delete/manage (403)", async ({
    page,
    playwright,
    baseURL,
    allowApiErrors,
  }) => {
    const tag = makeRunTag();
    const leadEmail = `qa-test-lead-${tag}@spbp.local`;
    const leadPassword = "QaLeadPassword123!";

    // Fetch an existing ministry from /api/admin/facilities
    const facListRes = await page.request.get("/api/admin/facilities");
    const facListJson = (await facListRes.json()) as {
      ministries: Array<{ id: string; name: string }>;
    };
    expect(facListJson.ministries.length).toBeGreaterThan(0);
    const targetMinistryId = facListJson.ministries[0].id;

    // Create temporary MINISTRY_LEAD user via Super Admin API
    const createLeadRes = await page.request.post("/api/admin/staff", {
      data: {
        email: leadEmail,
        fullName: `${QA_PREFIX} Ministry Lead ${tag}`,
        password: leadPassword,
        role: "MINISTRY_LEAD",
        ministryId: targetMinistryId,
      },
    });
    expect(createLeadRes.status()).toBe(201);

    const leadContext = await playwright.request.newContext({ baseURL });
    try {
      const loginRes = await leadContext.post("/api/admin/auth/login", {
        data: { email: leadEmail, password: leadPassword },
      });
      expect(loginRes.status()).toBe(200);

      // MINISTRY_LEAD can create reservation for own ministry, forced to PENDING_APPROVAL even if approveImmediately=true
      const postRes = await leadContext.post("/api/admin/facilities/reservations", {
        data: {
          facilityId: SEED_IDS.PARISH_HALL_ID,
          requesterName: `${QA_PREFIX} Ministry Req ${tag}`,
          requesterPhone: "+63 917 777 1212",
          purpose: `${QA_PREFIX} Ministry Meeting ${tag}`,
          startIso: "2028-09-10T01:00:00.000Z",
          endIso: "2028-09-10T03:00:00.000Z",
          approveImmediately: true,
        },
      });
      expect(postRes.status()).toBe(201);
      const created = (await postRes.json()) as {
        reservation: { id: string; status: string; ministryId: string | null };
      };
      expect(created.reservation.status).toBe("PENDING_APPROVAL");
      expect(created.reservation.ministryId).toBe(targetMinistryId);

      // MINISTRY_LEAD cannot approve, delete, or manage facilities
      allowApiErrors.allow("/api/admin/facilities", [403]);
      expect(
        (
          await leadContext.patch(`/api/admin/facilities/reservations/${created.reservation.id}`, {
            data: { status: "APPROVED" },
          })
        ).status()
      ).toBe(403);
      expect(
        (await leadContext.delete(`/api/admin/facilities/reservations/${created.reservation.id}`)).status()
      ).toBe(403);
      expect(
        (
          await leadContext.post("/api/admin/facilities", {
            data: { name: `${QA_PREFIX} Forbidden Fac ${tag}` },
          })
        ).status()
      ).toBe(403);
    } finally {
      await leadContext.dispose();
    }
  });

  test("5. UI Health — WCAG 2.2 AA (base & open modals) and zero overflow at 1440x900 & 390x844", async ({
    page,
  }) => {
    const tag = makeRunTag();
    const seeded = await seedFacilityReservation(tag);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/admin/facilities", { waitUntil: "networkidle" });
    await assertNoBlockingA11y(page, "/admin/facilities desktop");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // Open Approve Reservation modal and check Axe
    const row = page.locator("tr", { hasText: seeded.requesterName });
    await row.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByRole("dialog", { name: /Approve Facility Reservation/i })).toBeVisible();
    await assertNoBlockingA11y(page, "/admin/facilities Approve modal");
    await page.keyboard.press("Escape");

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoBlockingA11y(page, "/admin/facilities mobile");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
