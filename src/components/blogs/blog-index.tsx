"use client";

import { ArrowRight, ArrowUpRight, BookOpenText } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  AnimatedBackground,
  AnimatedGroup,
  InView,
} from "@/components/motion-primitives";
import { localizePath } from "@/i18n/config";
import { localizeBlogPost } from "@/i18n/content-overlays";
import { useLocale } from "@/i18n/context";
import { formatLocalizedDate, interpolate } from "@/i18n/format";
import { cn } from "@/lib/utils";

export interface PublicBlogPostItem {
  id: string;
  slug: string;
  title: string;
  category: string;
  excerpt: string;
  coverImage: string | null;
  authorName: string;
  publishedAtIso: string;
}

export function BlogIndex({ posts }: { posts: PublicBlogPostItem[] }) {
  const { locale, t } = useLocale();
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");

  const blogTabs = useMemo(
    () => [
      { id: "ALL", label: t.bulletins.tabs.ALL },
      { id: "PARISH_NEWS", label: t.bulletins.tabs.PARISH_NEWS },
      { id: "HOMILY", label: t.bulletins.tabs.HOMILY },
      { id: "MINISTRY_STORY", label: t.bulletins.tabs.MINISTRY_STORY },
      { id: "FORMATION", label: t.bulletins.tabs.FORMATION },
      { id: "ANNOUNCEMENT", label: t.bulletins.tabs.ANNOUNCEMENT },
    ],
    [t]
  );

  const categoryLabels = t.common.blogCategories as Record<string, string>;

  const availableTabs = useMemo(() => {
    const present = new Set(posts.map((p) => p.category));
    return blogTabs.filter((tab) => tab.id === "ALL" || present.has(tab.id));
  }, [blogTabs, posts]);

  const filteredPosts = useMemo(() => {
    if (selectedCategory === "ALL") return posts;
    return posts.filter((p) => p.category === selectedCategory);
  }, [posts, selectedCategory]);

  const rawLeadPost = filteredPosts[0] ?? null;
  const leadPost = rawLeadPost ? localizeBlogPost(rawLeadPost, locale) : null;
  const gridPosts = filteredPosts.slice(1).map((p) => localizeBlogPost(p, locale));

  return (
    <div className="space-y-12">
      <InView>
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-chiseled pb-6">
          <div
            role="tablist"
            aria-label={t.bulletins.tabs.ariaLabel}
            className="inline-flex flex-wrap items-center gap-1 rounded-md border border-chiseled bg-paper p-1"
          >
            <AnimatedBackground
              value={selectedCategory}
              onValueChange={(next) => {
                if (next) setSelectedCategory(next);
              }}
              className="rounded-md bg-umber"
              transition={{ type: "spring", bounce: 0.1, duration: 0.16 }}
            >
              {availableTabs.map((tab) => {
                const selected = selectedCategory === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    data-id={tab.id}
                    className={cn(
                      "whitespace-nowrap rounded-md px-4 py-2 text-xs font-semibold transition-colors",
                      selected ? "text-walnut-ink" : "text-muted-stone hover:text-ink"
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </AnimatedBackground>
          </div>

          <span className="tabular-nums text-xs font-medium text-muted-stone">
            {interpolate(
              filteredPosts.length === 1
                ? t.bulletins.countSingular
                : t.bulletins.countPlural,
              { count: filteredPosts.length }
            )}
          </span>
        </div>
      </InView>

      {!leadPost ? (
        <div className="rounded-2xl border border-dashed border-chiseled bg-paper p-14 text-center">
          <BookOpenText className="mx-auto h-6 w-6 text-ash-stone" aria-hidden="true" />
          <p className="mt-3 text-sm text-muted-stone">
            {t.bulletins.empty}
          </p>
        </div>
      ) : (
        <>
          {/* Featured 12-Column Lead Editorial Spread */}
          <InView>
            <Link
              href={localizePath(`/bulletins/${leadPost.slug}`, locale)}
              className="group grid gap-8 rounded-2xl border border-chiseled bg-paper p-6 shadow-xs transition-colors hover:border-brass sm:p-8 lg:grid-cols-12 lg:items-center"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-chiseled bg-ink lg:col-span-7">
                <Image
                  src={leadPost.coverImage || "/images/hero-sanctuary.jpg"}
                  alt={leadPost.title}
                  fill
                  priority
                  sizes="(min-width: 1024px) 54vw, 100vw"
                  className="object-cover"
                />
              </div>

              <div className="space-y-4 lg:col-span-5 lg:pl-2">
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-stone">
                  <span className="font-serif italic text-brass">
                    {categoryLabels[leadPost.category] ?? leadPost.category}
                  </span>
                  <span>·</span>
                  <time dateTime={leadPost.publishedAtIso} className="tabular-nums">
                    {formatLocalizedDate(leadPost.publishedAtIso, locale, "long")}
                  </time>
                </div>

                <h2 className="font-serif text-3xl font-normal leading-tight text-ink transition-colors group-hover:text-umber sm:text-4xl">
                  {leadPost.title}
                </h2>

                <p className="text-sm leading-relaxed text-muted-stone sm:text-base">
                  {leadPost.excerpt}
                </p>

                <div className="flex items-center justify-between border-t border-parchment pt-4 text-xs">
                  <span className="font-medium text-ink-secondary">{leadPost.authorName}</span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-umber">
                    <span>{t.bulletins.readFullArticle}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
              </div>
            </Link>
          </InView>

          {gridPosts.length > 0 && (
            <AnimatedGroup
              preset="blur-slide"
              className="grid gap-8 md:grid-cols-2 lg:grid-cols-3"
              itemClassName="flex"
            >
              {gridPosts.map((post) => (
                <Link
                  key={post.id}
                  href={localizePath(`/bulletins/${post.slug}`, locale)}
                  className="group flex w-full flex-col justify-between rounded-2xl border border-chiseled bg-paper p-6 shadow-xs transition-colors hover:border-brass"
                >
                  <div>
                    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-chiseled bg-ink">
                      <Image
                        src={post.coverImage || "/images/parish-courtyard.jpg"}
                        alt={post.title}
                        fill
                        sizes="(min-width: 1024px) 30vw, (min-width: 768px) 46vw, 100vw"
                        className="object-cover"
                      />
                    </div>
                    <div className="mt-4 flex items-center justify-between gap-2 text-xs text-muted-stone">
                      <span className="font-medium text-brass-deep">
                        {categoryLabels[post.category] ?? post.category}
                      </span>
                      <time dateTime={post.publishedAtIso} className="tabular-nums">
                        {formatLocalizedDate(post.publishedAtIso, locale, "short")}
                      </time>
                    </div>
                    <h3 className="mt-2 font-serif text-2xl font-normal leading-snug text-ink transition-colors group-hover:text-umber">
                      {post.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-muted-stone">
                      {post.excerpt}
                    </p>
                  </div>

                  <div className="mt-6 flex items-center justify-between border-t border-parchment pt-4 text-xs">
                    <span className="text-muted-stone">{post.authorName}</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-umber">
                      <span>{t.bulletins.readShort}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </Link>
              ))}
            </AnimatedGroup>
          )}
        </>
      )}
    </div>
  );
}
