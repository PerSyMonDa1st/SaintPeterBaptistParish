import { and, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { getDb } from "@/db";
import { blogPosts } from "@/db/schema/blogs";
import { HttpError, jsonError, jsonOk } from "@/lib/http";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const rows = await getDb()
      .select()
      .from(blogPosts)
      .where(and(eq(blogPosts.slug, slug), eq(blogPosts.status, "PUBLISHED")))
      .limit(1);

    if (!rows[0]) {
      throw new HttpError(404, "Blog post not found");
    }

    return jsonOk({ post: rows[0] });
  } catch (err) {
    return jsonError(err);
  }
}
