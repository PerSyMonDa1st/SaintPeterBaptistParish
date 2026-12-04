import { desc, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { blogPosts } from "@/db/schema/blogs";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { jsonError, jsonOk } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import { safeRevalidatePath, safeRevalidatePaths } from "@/lib/revalidate";
import { emitOutboxEvent } from "@/lib/sync/outbox";

const safeCoverImageSchema = z
  .string()
  .trim()
  .refine(
    (v) =>
      v === "" ||
      (v.startsWith("/images/") &&
        !v.includes("..") &&
        !v.includes("\\") &&
        !/%2e|%2f|%5c/i.test(v)),
    "Cover image must reference a valid local /images/ path"
  )
  .nullable()
  .optional();

const createBlogSchema = z.object({
  title: z.string().trim().min(3).max(200),
  slug: z.string().trim().min(2).max(160).optional(),
  category: z.enum(["HOMILY", "PARISH_NEWS", "FORMATION", "MINISTRY_STORY", "ANNOUNCEMENT"]),
  excerpt: z.string().trim().min(10).max(500),
  content: z.string().trim().min(20).max(20000),
  coverImage: safeCoverImageSchema,
  authorName: z.string().trim().min(2).max(120),
  status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).default("PUBLISHED"),
});

function toSlug(input: string): string {
  const base = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  return base || `post-${Date.now()}`;
}

export async function GET(req: NextRequest) {
  try {
    await requireStaffCapability(req, "blogs:manage");
    const posts = await getDb()
      .select()
      .from(blogPosts)
      .orderBy(desc(blogPosts.updatedAt), desc(blogPosts.createdAt))
      .limit(100);
    return jsonOk({ posts });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "blogs:manage");
    const body = createBlogSchema.parse(await req.json());
    const db = getDb();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();
    const id = uuidv7();
    const requestedSlug = toSlug(body.slug || body.title);

    const row = await db.transaction(async (tx) => {
      let slug = requestedSlug;
      const collision = await tx
        .select({ id: blogPosts.id })
        .from(blogPosts)
        .where(eq(blogPosts.slug, slug))
        .limit(1);
      if (collision[0]) {
        slug = `${slug.slice(0, 145)}-${id.slice(-6)}`;
      }

      const nextRow = {
        id,
        slug,
        title: body.title,
        category: body.category,
        excerpt: body.excerpt,
        content: body.content,
        coverImage:
          body.coverImage && body.coverImage.length > 0
            ? body.coverImage
            : "/images/hero-sanctuary.jpg",
        authorName: body.authorName,
        status: body.status,
        publishedAt: body.status === "PUBLISHED" ? now : null,
        authorId: user.id,
        originNode,
        updatedAt: now,
        createdAt: now,
      };

      await tx.insert(blogPosts).values(nextRow);
      await emitOutboxEvent(tx, {
        entityType: "blog_posts",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: {
          ...nextRow,
          publishedAt: nextRow.publishedAt?.toISOString() ?? null,
          updatedAt: now.toISOString(),
          createdAt: now.toISOString(),
        },
      });
      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "BLOG_POST_CREATED",
        entityType: "blog_posts",
        entityId: id,
        afterState: nextRow,
        originNode,
      });

      return nextRow;
    });

    safeRevalidatePaths(["/", "/bulletins"]);
    safeRevalidatePath("/bulletins/[slug]", "page");
    return jsonOk({ post: row }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
