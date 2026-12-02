import { desc, eq } from "drizzle-orm";
import { BlogIndex, type PublicBlogPostItem } from "@/components/blogs/blog-index";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import { getDb } from "@/db";
import { blogPosts } from "@/db/schema/blogs";

export const dynamic = "force-dynamic";

export default async function BulletinsPage() {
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
        eyebrow="Parish Bulletins"
        title="Parish Bulletins, Homilies & News"
        description="Weekly parish bulletins, messages from our priests, sacramental guides, and community updates from Old Moriones, Ocampo."
        image="/images/liturgy-altar.jpg"
        imageAlt="Beeswax candles lit on the linen-covered stone altar"
      />

      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20">
        <BlogIndex posts={posts} />
      </div>
    </div>
  );
}
