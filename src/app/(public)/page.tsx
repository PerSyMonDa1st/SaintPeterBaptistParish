import { asc, desc, eq } from "drizzle-orm";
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

export const dynamic = "force-dynamic";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function formatTime12h(time24: string): string {
  const [hourStr = "0", minuteStr = "00"] = time24.split(":");
  const hour = Number(hourStr);
  if (!Number.isFinite(hour)) return time24.slice(0, 5);
  const period = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}:${minuteStr} ${period}`;
}

export default async function HomePage() {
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
      liveNow = { id: liveRows[0].id, title: liveRows[0].title };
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
    ? `${firstSchedule.dayOfWeek !== null ? DAYS[firstSchedule.dayOfWeek] : firstSchedule.specialDate ?? "Upcoming"}, ${formatTime12h(firstSchedule.startTimePht)} (${firstSchedule.language})`
    : "Sunday & Weekday Masses (Philippine Time)";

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
