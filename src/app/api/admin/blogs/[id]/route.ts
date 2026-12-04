import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { blogPosts } from "@/db/schema/blogs";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { extractPgCode, HttpError, jsonError, jsonOk } from "@/lib/http";
import { safeRevalidatePath, safeRevalidatePaths } from "@/lib/revalidate";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidUuid } from "@/lib/time-slots";

const updateBlogSchema = z
  .object({
    title: z.string().trim().min(3).max(200).optional(),
    category: z.enum(["HOMILY", "PARISH_NEWS", "FORMATION", "MINISTRY_STORY", "ANNOUNCEMENT"]).optional(),
    excerpt: z.string().trim().min(10).max(500).optional(),
    content: z.string().trim().min(20).max(20000).optional(),
    coverImage: z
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
      .optional(),
    authorName: z.string().trim().min(2).max(120).optional(),
    status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field must be provided" });

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireStaffCapability(req, "blogs:manage");
    const { id } = await params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid blog post ID");
    }

    const rows = await getDb().select().from(blogPosts).where(eq(blogPosts.id, id)).limit(1);
    if (!rows[0]) throw new HttpError(404, "Blog post not found");

    return jsonOk({ post: rows[0] });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "blogs:manage");
    const { id } = await params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid blog post ID");
    }
    const body = updateBlogSchema.parse(await req.json());
    const db = getDb();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    const updatedPost = await db.transaction(async (tx) => {
      const existingRows = await tx.select().from(blogPosts).where(eq(blogPosts.id, id)).limit(1);
      const existing = existingRows[0];
      if (!existing) {
        throw new HttpError(404, "Blog post not found");
      }

      const nextStatus = body.status ?? existing.status;
      const nextPublishedAt =
        nextStatus === "PUBLISHED" ? (existing.publishedAt ?? now) : existing.publishedAt;

      const updatedValues = {
        title: body.title ?? existing.title,
        category: body.category ?? existing.category,
        excerpt: body.excerpt ?? existing.excerpt,
        content: body.content ?? existing.content,
        coverImage:
          body.coverImage === undefined
            ? existing.coverImage
            : body.coverImage && body.coverImage.length > 0
              ? body.coverImage
              : null,
        authorName: body.authorName ?? existing.authorName,
        status: nextStatus,
        publishedAt: nextPublishedAt,
        originNode,
        updatedAt: now,
      };

      const rows = await tx.update(blogPosts).set(updatedValues).where(eq(blogPosts.id, id)).returning();
      const updated = rows[0] ?? { ...existing, ...updatedValues };
      await emitOutboxEvent(tx, {
        entityType: "blog_posts",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: {
          ...updated,
          publishedAt: nextPublishedAt?.toISOString() ?? null,
          updatedAt: now.toISOString(),
          createdAt: existing.createdAt.toISOString(),
        },
      });
      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "BLOG_POST_UPDATED",
        entityType: "blog_posts",
        entityId: id,
        beforeState: existing,
        afterState: updated,
        originNode,
      });

      return updated;
    });

    safeRevalidatePaths(["/", "/bulletins"]);
    safeRevalidatePath("/bulletins/[slug]", "page");
    return jsonOk({ post: updatedPost });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "blogs:manage");
    const { id } = await params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid blog post ID");
    }
    const db = getDb();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    await db.transaction(async (tx) => {
      const existingRows = await tx.select().from(blogPosts).where(eq(blogPosts.id, id)).limit(1);
      const existing = existingRows[0];
      if (!existing) {
        throw new HttpError(404, "Blog post not found");
      }

      try {
        await tx.delete(blogPosts).where(eq(blogPosts.id, id));
      } catch (err) {
        if (extractPgCode(err) === "23503") {
          throw new HttpError(409, "Cannot delete blog post while referenced by other records.");
        }
        throw err;
      }

      await emitOutboxEvent(tx, {
        entityType: "blog_posts",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: {
          id,
          _deleted: true,
          updatedAt: now.toISOString(),
        },
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "BLOG_POST_DELETED",
        entityType: "blog_posts",
        entityId: id,
        beforeState: {
          slug: existing.slug,
          title: existing.title,
          status: existing.status,
        },
        originNode,
      });
    });

    safeRevalidatePaths(["/", "/bulletins"]);
    safeRevalidatePath("/bulletins/[slug]", "page");
    return jsonOk({ deleted: true, id });
  } catch (err) {
    return jsonError(err);
  }
}
