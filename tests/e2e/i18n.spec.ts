import { expect, test } from "@playwright/test";

const CLOUD_URL = process.env.E2E_CLOUD_URL || "http://localhost:3000";

test.describe("Public Site Multi-Language Support (EN / TL / BCL)", () => {
  test("switches between English, Tagalog, and Bikol across public routes, persists across reload, and keeps admin in English", async ({
    page,
    context,
  }) => {
    await page.goto(CLOUD_URL);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(
      page.locator("header").first().getByText("St. Peter Baptist Parish", { exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Welcome to St. Peter Baptist Parish" })
    ).toBeVisible();

    // Switch to Tagalog
    await page.getByTestId("language-switcher-trigger").click();
    await page.getByRole("option", { name: "Tagalog" }).click();

    await expect(page.locator("html")).toHaveAttribute("lang", "tl");
    await expect(
      page.locator("header").first().getByText("Parokya ni San Pedro Bautista", { exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Maligayang Pagdating sa Parokya ni San Pedro Bautista" })
    ).toBeVisible();

    const cookiesAfterTl = await context.cookies();
    expect(cookiesAfterTl.find((c) => c.name === "spbp_locale")?.value).toBe("tl");

    // Verify Tagalog persists across navigation to /about and /give
    await page.goto(`${CLOUD_URL}/about`);
    await expect(page.locator("html")).toHaveAttribute("lang", "tl");
    await expect(
      page.getByRole("heading", { name: "Tungkol sa Parokya ni San Pedro Bautista" })
    ).toBeVisible();

    await page.goto(`${CLOUD_URL}/give`);
    await expect(
      page.getByRole("heading", { name: "Magbigay Online sa Parokya ni San Pedro Bautista" })
    ).toBeVisible();

    // Switch to Central Bikol
    await page.getByTestId("language-switcher-trigger").click();
    await page.getByRole("option", { name: "Bikol" }).click();

    await expect(page.locator("html")).toHaveAttribute("lang", "bcl");
    await expect(
      page.locator("header").first().getByText("Parokya ni San Pedro Bautista", { exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Magdonar Online sa Parokya ni San Pedro Bautista" })
    ).toBeVisible();
    await expect(page.getByText("Give Online to")).toHaveCount(0);

    // Reload and verify SSR persistence in Bikol across all public routes
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "bcl");
    await expect(
      page.getByRole("heading", { name: "Magdonar Online sa Parokya ni San Pedro Bautista" })
    ).toBeVisible();

    const bikolRouteChecks: Array<{ path: string; heading: string }> = [
      { path: "/", heading: "Maogmang Pag-abot sa Parokya ni San Pedro Bautista" },
      { path: "/about", heading: "Manungod sa Parokya ni San Pedro Bautista" },
      { path: "/priests", heading: "Mga Nakadestinong Padi kan Parokya" },
      { path: "/masses", heading: "Mga Iskedyul nin Misa asin Intensyon" },
      { path: "/live", heading: "Sentro nin Live Stream kan Parokya" },
      { path: "/sacraments", heading: "Pagpareserba nin Sakramento asin Kahagadan nin Sertipiko" },
      { path: "/ministries", heading: "Mga Ministeryo asin Organisasyon kan Parokya" },
      { path: "/bulletins", heading: "Mga Bareta, Homiliya asin Anunsiyo kan Parokya" },
      { path: "/facilities", heading: "Mga Okasyon asin Pagpareserba nin Pasilidad" },
      { path: "/contact", heading: "Kontak asin Magbisita sa Parokya" },
      { path: "/track", heading: "Susogon an Saimong Kahagadan o Donasyon sa Parokya" },
    ];

    for (const check of bikolRouteChecks) {
      await page.goto(`${CLOUD_URL}${check.path}`);
      await expect(page.locator("html")).toHaveAttribute("lang", "bcl");
      await expect(page.getByRole("heading", { name: check.heading })).toBeVisible();
    }

    // Verify Staff Portal (/admin/login) stays in English even when spbp_locale=bcl
    await page.goto(`${CLOUD_URL}/admin/login`);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByText("Parish Staff Sign In")).toBeVisible();

    // Return to public site and switch back to English
    await page.goto(CLOUD_URL);
    await expect(page.locator("html")).toHaveAttribute("lang", "bcl");
    await page.getByTestId("language-switcher-trigger").click();
    await page.getByRole("option", { name: "English" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(
      page.locator("header").first().getByText("St. Peter Baptist Parish", { exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Welcome to St. Peter Baptist Parish" })
    ).toBeVisible();
  });
});
