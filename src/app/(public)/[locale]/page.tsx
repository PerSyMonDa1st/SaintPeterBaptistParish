import { asc, desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import {
  ClosingSanctuaryBand,
  HeroSanctuary,
  MassScheduleSpread,
  ParishJournalAndMinistriesSpread,
  ParishMarqueeBand,
  ParishServicesBento,
  ParishTrustAccordion,
  type HomeBlogPreview,
  type HomeLiveSession,
  type HomeMassSchedule,
  type HomeMinistryPreview,
} from "@/components/home/home-editorial-sections";
import { getDb } from "@/db";
import { ministries } from "@/db/schema/base-lookup";
import { blogPosts } from "@/db/schema/blogs";
import { livestreamSessions, massSchedules } from "@/db/schema/masses";
import { formatDayOfWeek, formatMassLanguage, formatTime24To12h } from "@/i18n/format";
import { getRouteI18n } from "@/i18n/server";
import { buildPublicMetadata } from "@/lib/seo";

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);
  return buildPublicMetadata({
    path: "/",
    title: t.common.metadata.title,
    description: t.common.metadata.description,
    locale,
    siteName: t.common.siteName,
    imageAlt: t.common.metadata.ogImageAlt,
  });
}

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);
  let liveNow: HomeLiveSession | null = null;
  let schedules: HomeMassSchedule[] = [];
  let recentPosts: HomeBlogPreview[] = [];
  let featuredMinistries: HomeMinistryPreview[] = [];

  try {
    const db = getDb();
    const [liveRows, scheduleRows, blogRows, ministryRows] = await Promise.all([
      db
        .select()
        .from(livestreamSessions)
        .where(eq(livestreamSessions.status, "LIVE"))
        .orderBy(desc(livestreamSessions.scheduledStartAt))
        .limit(1),
      db
        .select()
        .from(massSchedules)
        .where(eq(massSchedules.isActive, true))
        .orderBy(asc(massSchedules.dayOfWeek), asc(massSchedules.startTimePht))
        .limit(20),
      db
        .select()
        .from(blogPosts)
        .where(eq(blogPosts.status, "PUBLISHED"))
        .orderBy(desc(blogPosts.publishedAt), desc(blogPosts.createdAt))
        .limit(3),
      db
        .select()
        .from(ministries)
        .where(eq(ministries.isActive, true))
        .orderBy(asc(ministries.category), asc(ministries.name))
        .limit(4),
    ]);

    if (liveRows[0]) {
      liveNow = {
        id: liveRows[0].id,
        title: liveRows[0].title,
        celebrantName: liveRows[0].celebrantName,
      };
    }

    schedules = scheduleRows.map((row) => ({
      id: row.id,
      title: row.title,
      dayOfWeek: row.dayOfWeek,
      specialDate: row.specialDate,
      startTimePht: row.startTimePht,
      language: row.language,
      isLivestreamed: row.isLivestreamed,
    }));

    recentPosts = blogRows.map((post) => ({
      id: post.id,
      slug: post.slug,
      title: post.title,
      category: post.category,
      excerpt: post.excerpt,
      coverImage: post.coverImage,
      authorName: post.authorName,
      publishedAtIso: (post.publishedAt ?? post.createdAt).toISOString(),
    }));

    featuredMinistries = ministryRows.map((m) => ({
      id: m.id,
      name: m.name,
      category: m.category,
      description: m.description,
    }));
  } catch {
    // Allow page to render cleanly before DB migrations are applied
  }

  const firstSchedule = schedules[0];
  const nextMassLabel = firstSchedule
    ? `${
        firstSchedule.dayOfWeek !== null
          ? formatDayOfWeek(firstSchedule.dayOfWeek, locale)
          : firstSchedule.specialDate ?? t.home.hero.upcomingSpecialLabel
      }, ${formatTime24To12h(firstSchedule.startTimePht)} (${formatMassLanguage(firstSchedule.language, locale)})`
    : t.home.hero.defaultMassSchedule;

  return (
    <div className="w-full">
      <HeroSanctuary liveNow={liveNow} nextMassLabel={nextMassLabel} />
      <ParishMarqueeBand />
      <MassScheduleSpread schedules={schedules} />
      <ParishJournalAndMinistriesSpread posts={recentPosts} ministries={featuredMinistries} />
      <ParishServicesBento />
      <ParishTrustAccordion />
      <ClosingSanctuaryBand />
    </div>
  );
}
