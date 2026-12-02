import { and, desc, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { getDb } from "@/db";
import { blogPosts } from "@/db/schema/blogs";
import { jsonError, jsonOk } from "@/lib/http";

export async function GET(req: NextRequest) {
  try {
    const db = getDb();
    const category = req.nextUrl.searchParams.get("category")?.trim();

    const conditions = [eq(blogPosts.status, "PUBLISHED")];
    if (category) {
      conditions.push(eq(blogPosts.category, category));
    }

    const posts = await db
      .select({
        id: blogPosts.id,
        slug: blogPosts.slug,
        title: blogPosts.title,
        category: blogPosts.category,
        excerpt: blogPosts.excerpt,
        coverImage: blogPosts.coverImage,
        authorName: blogPosts.authorName,
        publishedAt: blogPosts.publishedAt,
        createdAt: blogPosts.createdAt,
      })
      .from(blogPosts)
      .where(and(...conditions))
      .orderBy(desc(blogPosts.publishedAt), desc(blogPosts.createdAt))
      .limit(50);

    return jsonOk({ posts });
  } catch (err) {
    return jsonError(err);
  }
}
