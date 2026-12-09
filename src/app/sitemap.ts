import type { MetadataRoute } from "next";
import { desc, eq, max } from "drizzle-orm";
import { getDb } from "@/db";
import { facilities, ministries } from "@/db/schema/base-lookup";
import { blogPosts } from "@/db/schema/blogs";
import { massSchedules } from "@/db/schema/masses";
import { parishPriests } from "@/db/schema/priests";
import { localizePath } from "@/i18n/config";
import { getSiteOrigin } from "@/lib/seo";

export const dynamic = "force-dynamic";

const STATIC_CONTENT_LAST_MODIFIED = new Date("2026-04-01T00:00:00Z");

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getSiteOrigin();

  let latestPostMod = STATIC_CONTENT_LAST_MODIFIED;
  let latestMassMod = STATIC_CONTENT_LAST_MODIFIED;
  let latestPriestMod = STATIC_CONTENT_LAST_MODIFIED;
  let latestMinistryMod = STATIC_CONTENT_LAST_MODIFIED;
  let latestFacilityMod = STATIC_CONTENT_LAST_MODIFIED;
  let posts: Array<{
    slug: string;
    updatedAt: Date;
    publishedAt: Date | null;
    createdAt: Date;
  }> = [];

  try {
    const db = getDb();
    const [massAgg, priestAgg, ministryAgg, facilityAgg, blogRows] = await Promise.all([
      db.select({ latest: max(massSchedules.updatedAt) }).from(massSchedules),
      db.select({ latest: max(parishPriests.updatedAt) }).from(parishPriests),
      db.select({ latest: max(ministries.updatedAt) }).from(ministries),
      db.select({ latest: max(facilities.updatedAt) }).from(facilities),
      db
        .select({
          slug: blogPosts.slug,
          updatedAt: blogPosts.updatedAt,
          publishedAt: blogPosts.publishedAt,
          createdAt: blogPosts.createdAt,
        })
        .from(blogPosts)
        .where(eq(blogPosts.status, "PUBLISHED"))
        .orderBy(desc(blogPosts.publishedAt), desc(blogPosts.createdAt))
        .limit(5000),
    ]);

    if (massAgg[0]?.latest) latestMassMod = new Date(massAgg[0].latest);
    if (priestAgg[0]?.latest) latestPriestMod = new Date(priestAgg[0].latest);
    if (ministryAgg[0]?.latest) latestMinistryMod = new Date(ministryAgg[0].latest);
    if (facilityAgg[0]?.latest) latestFacilityMod = new Date(facilityAgg[0].latest);
    posts = blogRows;

    if (posts[0]) {
      latestPostMod = posts.reduce<Date>((latest, post) => {
        const candidate = post.updatedAt ?? post.publishedAt ?? post.createdAt;
        return candidate > latest ? candidate : latest;
      }, STATIC_CONTENT_LAST_MODIFIED);
    }
  } catch {
    // Gracefully fall back to stable baseline timestamps if DB is unavailable
  }

  const latestOverall =
    latestPostMod > latestMassMod ? latestPostMod : latestMassMod;

  const routeItems: Array<{ path: string; lastModified: Date }> = [
    { path: "/", lastModified: latestOverall },
    { path: "/about", lastModified: STATIC_CONTENT_LAST_MODIFIED },
    { path: "/priests", lastModified: latestPriestMod },
    { path: "/masses", lastModified: latestMassMod },
    { path: "/live", lastModified: latestMassMod },
    { path: "/give", lastModified: STATIC_CONTENT_LAST_MODIFIED },
    { path: "/sacraments", lastModified: STATIC_CONTENT_LAST_MODIFIED },
    { path: "/ministries", lastModified: latestMinistryMod },
    { path: "/bulletins", lastModified: latestPostMod },
    { path: "/facilities", lastModified: latestFacilityMod },
    { path: "/contact", lastModified: STATIC_CONTENT_LAST_MODIFIED },
    { path: "/privacy", lastModified: STATIC_CONTENT_LAST_MODIFIED },
  ];

  for (const post of posts) {
    routeItems.push({
      path: `/bulletins/${encodeURIComponent(post.slug)}`,
      lastModified: post.updatedAt ?? post.publishedAt ?? post.createdAt,
    });
  }

  const entries: MetadataRoute.Sitemap = [];
  for (const item of routeItems) {
    const enUrl = `${baseUrl}${localizePath(item.path, "en")}`;
    const tlUrl = `${baseUrl}${localizePath(item.path, "tl")}`;
    const bclUrl = `${baseUrl}${localizePath(item.path, "bcl")}`;
    const hreflangAlternates = {
      languages: {
        en: enUrl,
        tl: tlUrl,
        "x-default": enUrl,
      },
    };

    entries.push(
      { url: enUrl, lastModified: item.lastModified, alternates: hreflangAlternates },
      { url: tlUrl, lastModified: item.lastModified, alternates: hreflangAlternates },
      { url: bclUrl, lastModified: item.lastModified }
    );
  }

  return entries;
}
