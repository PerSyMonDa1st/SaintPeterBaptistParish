import type { MetadataRoute } from "next";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { blogPosts } from "@/db/schema/blogs";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

const PUBLIC_ROUTES: Array<{
  path: string;
  changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
  priority: number;
}> = [
  { path: "", changeFrequency: "daily", priority: 1.0 },
  { path: "/about", changeFrequency: "monthly", priority: 0.8 },
  { path: "/priests", changeFrequency: "monthly", priority: 0.8 },
  { path: "/masses", changeFrequency: "weekly", priority: 0.9 },
  { path: "/live", changeFrequency: "daily", priority: 0.9 },
  { path: "/give", changeFrequency: "monthly", priority: 0.9 },
  { path: "/sacraments", changeFrequency: "monthly", priority: 0.8 },
  { path: "/ministries", changeFrequency: "monthly", priority: 0.8 },
  { path: "/bulletins", changeFrequency: "daily", priority: 0.8 },
  { path: "/facilities", changeFrequency: "weekly", priority: 0.7 },
  { path: "/contact", changeFrequency: "monthly", priority: 0.7 },
  { path: "/track", changeFrequency: "monthly", priority: 0.6 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getEnv().APP_BASE_URL.replace(/\/$/, "");
  const now = new Date();

  const entries: MetadataRoute.Sitemap = PUBLIC_ROUTES.map((route) => ({
    url: `${baseUrl}${route.path || "/"}`,
    lastModified: now,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));

  try {
    const posts = await getDb()
      .select({
        slug: blogPosts.slug,
        updatedAt: blogPosts.updatedAt,
        publishedAt: blogPosts.publishedAt,
        createdAt: blogPosts.createdAt,
      })
      .from(blogPosts)
      .where(eq(blogPosts.status, "PUBLISHED"))
      .orderBy(desc(blogPosts.publishedAt), desc(blogPosts.createdAt))
      .limit(200);

    for (const post of posts) {
      entries.push({
        url: `${baseUrl}/bulletins/${encodeURIComponent(post.slug)}`,
        lastModified: post.updatedAt ?? post.publishedAt ?? post.createdAt,
        changeFrequency: "weekly",
        priority: 0.7,
      });
    }
  } catch {
    // Gracefully return static public routes if DB is unavailable
  }

  return entries;
}
