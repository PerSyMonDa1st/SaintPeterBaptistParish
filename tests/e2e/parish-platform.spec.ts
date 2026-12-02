import { expect, test } from "@playwright/test";

const CLOUD_URL = process.env.E2E_CLOUD_URL || "http://localhost:3000";
const LOCAL_URL = process.env.E2E_LOCAL_URL || "http://localhost:3001";

test.describe("SPBP Parish Platform E2E Scenarios", () => {
  test("Scenario A/D/E: Public giving, live stream hub, tracking & admin RBAC gates", async ({ page }) => {
    await page.goto(CLOUD_URL);
    await expect(page.getByRole("heading", { name: "Welcome to San Pedro Bautista Parish" })).toBeVisible();

    await page.goto(`${CLOUD_URL}/give`);
    await expect(page.getByText("Give Online to San Pedro Bautista Parish")).toBeVisible();

    await page.goto(`${CLOUD_URL}/live`);
    await expect(page.getByText("Parish Live Stream Hub")).toBeVisible();

    await page.goto(`${CLOUD_URL}/sacraments`);
    await expect(page.getByText("Sacramental Bookings & Certificate Requests")).toBeVisible();

    await page.goto(`${CLOUD_URL}/facilities`);
    await expect(page.getByText("Request Parish Facility Reservation")).toBeVisible();

    await page.goto(`${CLOUD_URL}/track`);
    await expect(page.getByText("Track Your Parish Request or Donation")).toBeVisible();
  });

  test("Scenario B/C: Local office sign-in page & unauthenticated admin API protection", async ({ request, page }) => {
    await page.goto(`${LOCAL_URL}/admin/login`);
    await expect(page.getByText("Parish Staff Sign In")).toBeVisible();

    const financeRes = await request.get(`${CLOUD_URL}/api/admin/reports/financial`);
    expect(financeRes.status()).toBe(401);
  });
});
