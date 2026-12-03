import { expect, test } from "@playwright/test";

const CLOUD_URL = process.env.E2E_CLOUD_URL || "http://localhost:3000";

test.describe("Public Site Multi-Language Support (EN / TL / BCL)", () => {
  test("switches between English, Tagalog, and Bikol, persists across reload, and keeps admin in English", async ({
    page,
    context,
  }) => {
    await page.goto(CLOUD_URL);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(
      page.getByRole("heading", { name: "Welcome to San Pedro Bautista Parish" })
    ).toBeVisible();

    // Switch to Tagalog
    await page.getByTestId("language-switcher-trigger").click();
    await page.getByRole("option", { name: "Tagalog" }).click();

    await expect(page.locator("html")).toHaveAttribute("lang", "tl");
    await expect(
      page.getByRole("heading", { name: "Maligayang Pagdating sa Parokya ni San Pedro Bautista" })
    ).toBeVisible();

    const cookiesAfterTl = await context.cookies();
    expect(cookiesAfterTl.find((c) => c.name === "spbp_locale")?.value).toBe("tl");

    // Verify Tagalog persists across navigation to /about and /masses
    await page.goto(`${CLOUD_URL}/about`);
    await expect(page.locator("html")).toHaveAttribute("lang", "tl");
    await expect(
      page.getByRole("heading", { name: "Tungkol sa Parokya ni San Pedro Bautista" })
    ).toBeVisible();

    await page.goto(`${CLOUD_URL}/masses`);
    await expect(
      page.getByRole("heading", { name: "Mga Iskedyul ng Misa at Intensyon" })
    ).toBeVisible();

    // Switch to Central Bikol
    await page.getByTestId("language-switcher-trigger").click();
    await page.getByRole("option", { name: "Bikol" }).click();

    await expect(page.locator("html")).toHaveAttribute("lang", "bcl");
    await expect(
      page.getByRole("heading", { name: "Mga Iskedyul nin Misa asin Intensyon" })
    ).toBeVisible();

    // Reload and verify SSR persistence in Bikol
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "bcl");
    await expect(
      page.getByRole("heading", { name: "Mga Iskedyul nin Misa asin Intensyon" })
    ).toBeVisible();

    await page.goto(CLOUD_URL);
    await expect(
      page.getByRole("heading", { name: "Maogmang Pag-abot sa Parokya ni San Pedro Bautista" })
    ).toBeVisible();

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
      page.getByRole("heading", { name: "Welcome to San Pedro Bautista Parish" })
    ).toBeVisible();
  });
});
