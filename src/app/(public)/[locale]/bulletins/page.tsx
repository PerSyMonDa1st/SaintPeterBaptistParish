import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { BlogIndex, type PublicBlogPostItem } from "@/components/blogs/blog-index";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import { getDb } from "@/db";
import { blogPosts } from "@/db/schema/blogs";
import { localizePath } from "@/i18n/config";
import { getRouteI18n } from "@/i18n/server";
import {
  buildBreadcrumbJsonLd,
  buildPublicMetadata,
  getSiteOrigin,
  serializeJsonLd,
} from "@/lib/seo";

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);
  return buildPublicMetadata({
    path: "/bulletins",
    title: t.bulletins.metadata.title,
    description: t.bulletins.metadata.description,
    locale,
    siteName: t.common.siteName,
    image: "/images/liturgy-altar.jpg",
    imageAlt: t.bulletins.hero.imageAlt,
  });
}

export default async function BulletinsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);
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

  const origin = getSiteOrigin();
  const breadcrumbJsonLd = buildBreadcrumbJsonLd(
    origin,
    [
      { name: t.common.nav.home, path: "/" },
      { name: t.bulletins.hero.title, path: "/bulletins" },
    ],
    locale
  );
  const collectionJsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: t.bulletins.metadata.title,
    description: t.bulletins.metadata.description,
    url: `${origin}${localizePath("/bulletins", locale)}`,
    publisher: { "@id": `${origin}/#parish` },
  };

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(collectionJsonLd) }}
      />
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
