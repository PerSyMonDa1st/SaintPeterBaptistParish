import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { BlogIndex, type PublicBlogPostItem } from "@/components/blogs/blog-index";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import { getDb } from "@/db";
import { blogPosts } from "@/db/schema/blogs";
import { getServerI18n } from "@/i18n/server";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerI18n();
  return {
    title: t.bulletins.metadata.title,
    description: t.bulletins.metadata.description,
  };
}

export default async function BulletinsPage() {
  const { t } = await getServerI18n();
  let posts: PublicBlogPostItem[] = [];

  try {
    const rows = await getDb()
      .select()
      .from(blogPosts)
      .where(eq(blogPosts.status, "PUBLISHED"))
      .orderBy(desc(blogPosts.publishedAt), desc(blogPosts.createdAt))
      .limit(50);

    posts = rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      category: row.category,
      excerpt: row.excerpt,
      coverImage: row.coverImage,
      authorName: row.authorName,
      publishedAtIso: (row.publishedAt ?? row.createdAt).toISOString(),
    }));
  } catch {
    // Allow rendering cleanly before migrations
  }

  return (
    <div>
      <PublicPageHero
        eyebrow={t.bulletins.hero.eyebrow}
        title={t.bulletins.hero.title}
        description={t.bulletins.hero.description}
        image="/images/liturgy-altar.jpg"
        imageAlt={t.bulletins.hero.imageAlt}
      />

      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20">
        <BlogIndex posts={posts} />
      </div>
    </div>
  );
}
