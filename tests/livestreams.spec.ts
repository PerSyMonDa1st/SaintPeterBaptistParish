import AxeBuilder from "@axe-core/playwright";
import { Pool } from "pg";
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

test.describe("Livestream Sessions (/admin/livestreams) — Full CRUD, Auto-Archive Outbox & UI Health", () => {
  test.afterEach(async () => {
    await cleanupQaTestRecords();
  });

  test.afterAll(async () => {
    await cleanupQaTestRecords();
    await closeTestDbPool();
  });

  test("1. Livestream Sessions — Future Schedule Create, Edit Modal, Set LIVE, Archive & Delete Modals", async ({
    page,
  }) => {
    const tag = makeRunTag();
    const title = `${QA_PREFIX} Future Stream ${tag}`;
    const updatedTitle = `${QA_PREFIX} Future Stream Updated ${tag}`;

    await page.goto("/admin/livestreams", { waitUntil: "networkidle" });

    // Create SCHEDULED livestream with future PHT date & time
    await page.locator("#stream-title").fill(title);
    await page.locator("#stream-platform").selectOption("YOUTUBE");
    await page.locator("#stream-status").selectOption("SCHEDULED");
    await page.locator("#stream-url").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    await page.locator("#stream-celebrant").fill(`${QA_PREFIX} Fr. Pablo`);
    await page.locator("#stream-date").fill("2028-11-15");
    await page.locator("#stream-time").fill("17:30");

    const [createRes] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/livestreams") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Publish Stream" }).click(),
    ]);
    expect(createRes.status()).toBe(201);
    const streamId = ((await createRes.json()) as { stream: { id: string } }).stream.id;

    // Reload -> verify Read persistence including scheduled PHT date & time
    await page.reload({ waitUntil: "networkidle" });
    const item = page.locator("li", { hasText: title });
    await expect(item).toBeVisible();
    await expect(item).toContainText("2028-11-15 · 17:30 PHT");
    await expect(item).toContainText(/Scheduled/i);

    // Edit Modal -> Update title, celebrant & time -> Reload
    await item.getByRole("button", { name: "Edit" }).click();
    const editDialog = page.getByRole("dialog", { name: "Edit Livestream Session" });
    await expect(editDialog).toBeVisible();
    await editDialog.locator("#edit-stream-title-input").fill(updatedTitle);
    await editDialog.locator("#edit-stream-time").fill("18:00");
    await editDialog.locator("#edit-stream-url").fill("https://www.youtube.com/watch?v=aqz-KE-bpKQ");

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/livestreams/${streamId}`) && r.request().method() === "PATCH"
      ),
      editDialog.getByRole("button", { name: "Save Broadcast" }).click(),
    ]);
    await expect(editDialog).toBeHidden();

    await page.reload({ waitUntil: "networkidle" });
    const updatedItem = page.locator("li", { hasText: updatedTitle });
    await expect(updatedItem).toBeVisible();
    await expect(updatedItem).toContainText("2028-11-15 · 18:00 PHT");

    // Set LIVE via ConfirmDialog -> Archive via ConfirmDialog -> Delete via ConfirmDialog
    await updatedItem.getByRole("button", { name: "Set LIVE" }).click();
    const liveDialog = page.getByRole("dialog", { name: "Set Broadcast LIVE" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/livestreams/${streamId}`) && r.request().method() === "PATCH"
      ),
      liveDialog.getByRole("button", { name: "Confirm Go LIVE" }).click(),
    ]);
    await expect(updatedItem).toContainText(/Live/i);

    await updatedItem.getByRole("button", { name: "Archive" }).click();
    const archiveDialog = page.getByRole("dialog", { name: "Archive Livestream Session" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/livestreams/${streamId}`) && r.request().method() === "PATCH"
      ),
      archiveDialog.getByRole("button", { name: "Confirm Archive" }).click(),
    ]);
    await expect(updatedItem).toContainText(/Archived/i);

    await updatedItem.getByRole("button", { name: "Delete" }).click();
    const delDialog = page.getByRole("dialog", { name: "Delete Livestream Session" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes(`/api/admin/livestreams/${streamId}`) && r.request().method() === "DELETE"
      ),
      delDialog.getByRole("button", { name: "Confirm Deletion" }).click(),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("li", { hasText: updatedTitle })).toHaveCount(0);
  });

  test("2. Auto-Archive Emits sync_outbox Event (P0 Fix), Live Delete 409 Guard & URL/UUID Validation", async ({
    page,
    allowApiErrors,
  }) => {
    const tag = makeRunTag();
    const titleA = `${QA_PREFIX} LiveStream A ${tag}`;
    const titleB = `${QA_PREFIX} LiveStream B ${tag}`;

    // Publish Stream A as LIVE
    const resA = await page.request.post("/api/admin/livestreams", {
      data: {
        title: titleA,
        platform: "YOUTUBE",
        sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        scheduledStartAt: new Date().toISOString(),
        status: "LIVE",
      },
    });
    expect(resA.status()).toBe(201);
    const idA = ((await resA.json()) as { stream: { id: string } }).stream.id;

    // Live stream cannot be deleted directly (409)
    allowApiErrors.allow(`/api/admin/livestreams/${idA}`, [409]);
    expect((await page.request.delete(`/api/admin/livestreams/${idA}`)).status()).toBe(409);

    // Publish Stream B as LIVE -> auto-archives Stream A AND emits sync_outbox UPSERT for Stream A
    const resB = await page.request.post("/api/admin/livestreams", {
      data: {
        title: titleB,
        platform: "YOUTUBE",
        sourceUrl: "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
        scheduledStartAt: new Date().toISOString(),
        status: "LIVE",
      },
    });
    expect(resB.status()).toBe(201);

    const dbUrl = process.env.DATABASE_URL || "postgres://spbp:spbp_dev_password@localhost:5433/spbp_cloud";
    const pgPool = new Pool({ connectionString: dbUrl, max: 2 });
    try {
      const streamRow = await pgPool.query("SELECT status FROM livestream_sessions WHERE id = $1", [idA]);
      expect(streamRow.rows[0]?.status).toBe("ARCHIVED");

      const outboxRows = await pgPool.query(
        `SELECT operation, payload->>'status' AS payload_status
         FROM sync_outbox
         WHERE entity_type = 'livestream_sessions' AND entity_id = $1
         ORDER BY seq_id DESC`,
        [idA]
      );
      expect(outboxRows.rows[0]?.operation).toBe("UPSERT");
      expect(outboxRows.rows[0]?.payload_status).toBe("ARCHIVED");
    } finally {
      await pgPool.end();
    }

    // Invalid URL & UUID validation
    allowApiErrors.allow("/api/admin/livestreams", [400]);
    expect(
      (
        await page.request.post("/api/admin/livestreams", {
          data: {
            title: `${QA_PREFIX} BadUrl`,
            platform: "YOUTUBE",
            sourceUrl: "https://evil.example.com/watch?v=123",
            scheduledStartAt: new Date().toISOString(),
            status: "SCHEDULED",
          },
        })
      ).status()
    ).toBe(400);
    expect((await page.request.get("/api/admin/livestreams/not-a-uuid")).status()).toBe(400);
  });

  test("3. UI Health — WCAG 2.2 AA (base & open Edit modal) and zero overflow at 1440x900 & 390x844", async ({
    page,
  }) => {
    const tag = makeRunTag();
    const res = await page.request.post("/api/admin/livestreams", {
      data: {
        title: `${QA_PREFIX} Health Stream ${tag}`,
        platform: "YOUTUBE",
        sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        scheduledStartAt: "2028-12-01T01:00:00.000Z",
        status: "SCHEDULED",
      },
    });
    expect(res.status()).toBe(201);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/admin/livestreams", { waitUntil: "networkidle" });
    await assertNoBlockingA11y(page, "/admin/livestreams desktop");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    const item = page.locator("li", { hasText: `${QA_PREFIX} Health Stream ${tag}` });
    await item.getByRole("button", { name: "Edit" }).click();
    await expect(page.getByRole("dialog", { name: "Edit Livestream Session" })).toBeVisible();
    await assertNoBlockingA11y(page, "/admin/livestreams Edit modal");
    await page.keyboard.press("Escape");

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoBlockingA11y(page, "/admin/livestreams mobile");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
