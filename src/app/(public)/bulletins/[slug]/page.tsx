import { and, desc, eq, ne } from "drizzle-orm";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InView } from "@/components/motion-primitives";
import { getDb } from "@/db";
import { blogPosts } from "@/db/schema/blogs";
import { localizeBlogPost } from "@/i18n/content-overlays";
import { formatLocalizedDate, interpolate } from "@/i18n/format";
import { getServerI18n } from "@/i18n/server";

export const dynamic = "force-dynamic";

export default async function BulletinDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { locale, t } = await getServerI18n();
  const categoryLabels = t.common.blogCategories as Record<string, string>;
  const db = getDb();

  const rows = await db
    .select()
    .from(blogPosts)
    .where(and(eq(blogPosts.slug, slug), eq(blogPosts.status, "PUBLISHED")))
    .limit(1);

  const rawPost = rows[0];
  if (!rawPost) notFound();
  const post = localizeBlogPost(rawPost, locale);

  const rawRelated = await db
    .select()
    .from(blogPosts)
    .where(and(eq(blogPosts.status, "PUBLISHED"), ne(blogPosts.id, post.id)))
    .orderBy(desc(blogPosts.publishedAt), desc(blogPosts.createdAt))
    .limit(2);

  const related = rawRelated.map((item) => localizeBlogPost(item, locale));

  const publishedDate = formatLocalizedDate(post.publishedAt ?? post.createdAt, locale, "long");

  const paragraphs = post.content
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <article className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
      <div className="mb-8">
        <Link
          href="/bulletins"
          className="inline-flex items-center gap-2 text-xs font-semibold text-umber transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t.bulletins.detail.backToBulletins}</span>
        </Link>
      </div>

      <header className="mx-auto max-w-3xl text-center">
        <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-muted-stone">
          <span className="font-serif text-sm italic text-brass">
            {categoryLabels[post.category] ?? post.category}
          </span>
          <span>·</span>
          <time dateTime={(post.publishedAt ?? post.createdAt).toISOString()} className="tabular-nums">
            {publishedDate}
          </time>
        </div>

        <h1 className="mt-3 font-serif text-3xl font-normal leading-[1.08] tracking-[-0.025em] text-ink sm:text-5xl">
          {post.title}
        </h1>

        <p className="mt-4 text-base leading-relaxed text-muted-stone sm:text-lg">
          {post.excerpt}
        </p>

        <div className="mt-5 text-xs font-medium text-ink-secondary">
          {interpolate(t.bulletins.detail.writtenBy, { author: post.authorName })}
        </div>
      </header>

      <div className="mx-auto mt-10 max-w-5xl">
        <div className="relative aspect-[16/9] w-full overflow-hidden rounded-2xl border border-chiseled bg-ink">
          <Image
            src={post.coverImage || "/images/hero-sanctuary.jpg"}
            alt={post.title}
            fill
            priority
            sizes="(min-width: 1024px) 1024px, 100vw"
            className="object-cover"
          />
        </div>
      </div>

      <InView className="mx-auto mt-12 max-w-3xl space-y-6 text-base leading-[1.82] text-ink-secondary sm:text-[17px]">
        {paragraphs.map((paragraph, idx) => (
          <p key={idx}>{paragraph}</p>
        ))}
      </InView>

      {related.length > 0 && (
        <section className="mx-auto mt-16 max-w-5xl border-t border-chiseled pt-12">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-serif text-2xl font-normal text-ink">
              {t.bulletins.detail.moreTitle}
            </h2>
            <Link
              href="/bulletins"
              className="text-xs font-semibold text-umber underline decoration-brass underline-offset-4 hover:text-ink"
            >
              {t.bulletins.detail.viewAll}
            </Link>
          </div>

          <div className="mt-6 grid gap-6 md:grid-cols-2">
            {related.map((item) => (
              <Link
                key={item.id}
                href={`/bulletins/${item.slug}`}
                className="group flex flex-col justify-between rounded-2xl border border-chiseled bg-paper p-6 transition-colors hover:border-brass"
              >
                <div>
                  <span className="font-serif text-xs italic text-brass">
                    {categoryLabels[item.category] ?? item.category}
                  </span>
                  <h3 className="mt-1.5 font-serif text-xl font-normal text-ink transition-colors group-hover:text-umber">
                    {item.title}
                  </h3>
                  <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted-stone">
                    {item.excerpt}
                  </p>
                </div>
                <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-umber">
                  <span>{t.bulletins.detail.readBulletin}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
