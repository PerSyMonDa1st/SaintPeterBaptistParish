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

test.describe("Parish Blogs (/admin/blogs) — Full CRUD, Modals, Validation & UI Health", () => {
  test.afterEach(async () => {
    await cleanupQaTestRecords();
  });

  test.afterAll(async () => {
    await cleanupQaTestRecords();
    await closeTestDbPool();
  });

  test("1. Parish Blog Posts — Create Draft, Edit Content Modal, Publish, Unpublish/Archive/Delete Modals", async ({
    page,
  }) => {
    const tag = makeRunTag();
    const title = `${QA_PREFIX} Reflection ${tag}`;
    const updatedTitle = `${QA_PREFIX} Reflection Revised ${tag}`;
    const updatedBody = `${QA_PREFIX} Revised reflection paragraphs describing Advent parish preparations ${tag}.`;

    await page.goto("/admin/blogs", { waitUntil: "networkidle" });

    // Create Draft
    await page.locator("#blog-title").fill(title);
    await page.locator("#blog-category").selectOption("HOMILY");
    await page.locator("#blog-status").selectOption("DRAFT");
    await page.locator("#blog-excerpt").fill(`${QA_PREFIX} Short Advent summary for parishioners ${tag}.`);
    await page.locator("#blog-content").fill(`${QA_PREFIX} Initial parish journal article text ${tag}.`);

    const [createRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/admin/blogs") && r.request().method() === "POST"),
      page.getByRole("button", { name: "Save Draft" }).click(),
    ]);
    expect(createRes.status()).toBe(201);
    const createdJson = (await createRes.json()) as { post: { id: string; slug: string } };
    const postId = createdJson.post.id;

    // Reload -> Read persistence
    await page.reload({ waitUntil: "networkidle" });
    const row = page.locator("tr", { hasText: title });
    await expect(row).toBeVisible();
    await expect(row).toContainText(/Draft/i);

    // Edit Content Modal -> Update -> Reload
    await row.getByRole("button", { name: "Edit" }).click();
    const editDialog = page.getByRole("dialog", { name: "Edit Parish Journal Entry" });
    await expect(editDialog).toBeVisible();
    await editDialog.locator("#edit-blog-title").fill(updatedTitle);
    await editDialog.locator("#edit-blog-content").fill(updatedBody);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/api/admin/blogs/${postId}`) && r.request().method() === "PATCH"),
      editDialog.getByRole("button", { name: "Save Article" }).click(),
    ]);
    await expect(editDialog).toBeHidden();

    await page.reload({ waitUntil: "networkidle" });
    const updatedRow = page.locator("tr", { hasText: updatedTitle });
    await expect(updatedRow).toBeVisible();

    // Publish -> verify public /blogs/[slug] renders updated content
    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/api/admin/blogs/${postId}`) && r.request().method() === "PATCH"),
      updatedRow.getByRole("button", { name: "Publish" }).click(),
    ]);
    await expect(updatedRow).toContainText(/Published/i);

    const publicRes = await page.request.get(`/bulletins/${createdJson.post.slug}`);
    expect(publicRes.status()).toBe(200);
    expect(await publicRes.text()).toContain(updatedTitle);

    // Unpublish via ConfirmDialog -> Reload -> Draft
    await updatedRow.getByRole("button", { name: "Unpublish" }).click();
    const unpubDialog = page.getByRole("dialog", { name: "Unpublish Journal Entry" });
    await expect(unpubDialog).toBeVisible();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/api/admin/blogs/${postId}`) && r.request().method() === "PATCH"),
      unpubDialog.getByRole("button", { name: "Confirm Unpublish" }).click(),
    ]);
    await expect(updatedRow).toContainText(/Draft/i);

    // Archive via ConfirmDialog -> Archived
    await updatedRow.getByRole("button", { name: "Archive" }).click();
    const archDialog = page.getByRole("dialog", { name: "Archive Journal Entry" });
    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/api/admin/blogs/${postId}`) && r.request().method() === "PATCH"),
      archDialog.getByRole("button", { name: "Confirm Archive" }).click(),
    ]);
    await expect(updatedRow).toContainText(/Archived/i);

    // Delete via ConfirmDialog -> Reload -> Removed
    await updatedRow.getByRole("button", { name: "Delete" }).click();
    const delDialog = page.getByRole("dialog", { name: "Delete Journal Entry" });
    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/api/admin/blogs/${postId}`) && r.request().method() === "DELETE"),
      delDialog.getByRole("button", { name: "Confirm Deletion" }).click(),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("tr", { hasText: updatedTitle })).toHaveCount(0);
  });

  test("2. Validation 400 Guards & UI Health — WCAG 2.2 AA (base & open Edit modal) and zero overflow", async ({
    page,
    allowApiErrors,
  }) => {
    const tag = makeRunTag();
    const seededTitle = `${QA_PREFIX} Health Blog ${tag}`;
    const createRes = await page.request.post("/api/admin/blogs", {
      data: {
        title: seededTitle,
        category: "PARISH_NEWS",
        excerpt: `${QA_PREFIX} Health check excerpt summary ${tag}.`,
        content: `${QA_PREFIX} Health check body text with sufficient length ${tag}.`,
        authorName: "Parish Desk",
        status: "PUBLISHED",
      },
    });
    expect(createRes.status()).toBe(201);

    allowApiErrors.allow("/api/admin/blogs", [400]);
    expect((await page.request.get("/api/admin/blogs/not-a-uuid")).status()).toBe(400);
    expect(
      (
        await page.request.post("/api/admin/blogs", {
          data: {
            title: `${QA_PREFIX} Short`,
            category: "PARISH_NEWS",
            excerpt: "Too short",
            content: "Too short",
            coverImage: "https://external.invalid/evil.jpg",
            authorName: "Desk",
          },
        })
      ).status()
    ).toBe(400);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/admin/blogs", { waitUntil: "networkidle" });
    await assertNoBlockingA11y(page, "/admin/blogs desktop");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    const row = page.locator("tr", { hasText: seededTitle });
    await row.getByRole("button", { name: "Edit" }).click();
    await expect(page.getByRole("dialog", { name: "Edit Parish Journal Entry" })).toBeVisible();
    await assertNoBlockingA11y(page, "/admin/blogs Edit modal");
    await page.keyboard.press("Escape");

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoBlockingA11y(page, "/admin/blogs mobile");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
