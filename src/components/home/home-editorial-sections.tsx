"use client";

import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  HeartHandshake,
  Play,
  PlayCircle,
  Plus,
  ScrollText,
  Search,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useMemo, useRef, useState } from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  AnimatedBackground,
  AnimatedGroup,
  InfiniteSlider,
  InView,
  Magnetic,
  MorphingDialog,
  MorphingDialogClose,
  MorphingDialogContainer,
  MorphingDialogContent,
  MorphingDialogTrigger,
  ProgressiveBlur,
  Spotlight,
  TransitionPanel,
} from "@/components/motion-primitives";
import { useNavigationPending } from "@/components/ui/navigation-progress";
import { Spinner } from "@/components/ui/spinner";
import { localizePath } from "@/i18n/config";
import { useLocale } from "@/i18n/context";
import {
  formatDayOfWeek,
  formatLocalizedDate,
  formatMassLanguage,
  formatTime24To12h,
  interpolate,
} from "@/i18n/format";
import {
  localizeBlogPost,
  localizeMassScheduleTitle,
  localizeMinistry,
} from "@/i18n/content-overlays";
import { cn } from "@/lib/utils";

export interface HomeLiveSession {
  id: string;
  title: string;
  celebrantName?: string | null;
}

function formatLiveSessionCopy(
  title: string,
  celebrantName?: string | null
): { heading: string; subtitle: string | null } {
  const cleaned = title
    .replace(/\s+/g, " ")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .trim();

  const prepositionMatch = cleaned.match(/^(.+?)\s+(?:on\s+the|for\s+the|of\s+the)\s+(.+)$/i);
  if (prepositionMatch) {
    return {
      heading: prepositionMatch[1].trim(),
      subtitle: prepositionMatch[2].trim(),
    };
  }

  const separatorMatch = cleaned.match(/^(.+?)\s+[—–|-]\s+(.+)$/);
  if (separatorMatch) {
    return {
      heading: separatorMatch[1].trim(),
      subtitle: separatorMatch[2].trim(),
    };
  }

  return {
    heading: cleaned,
    subtitle: celebrantName?.trim() || null,
  };
}

export interface HomeMassSchedule {
  id: string;
  title: string;
  dayOfWeek: number | null;
  specialDate: string | null;
  startTimePht: string;
  language: string;
  isLivestreamed: boolean;
}

export interface HomeMinistryPreview {
  id: string;
  name: string;
  category: string;
  description: string | null;
}

export interface HomeBlogPreview {
  id: string;
  slug: string;
  title: string;
  category: string;
  excerpt: string;
  coverImage: string | null;
  authorName: string;
  publishedAtIso: string;
}

export function HeroSanctuary({
  liveNow,
  nextMassLabel,
}: {
  liveNow: HomeLiveSession | null;
  nextMassLabel: string;
}) {
  const { locale, t } = useLocale();
  const heroRef = useRef<HTMLElement | null>(null);
  const prefersReduced = useReducedMotion();
  const [liveCardDismissed, setLiveCardDismissed] = useState(false);
  const liveCopy = liveNow
    ? formatLiveSessionCopy(liveNow.title, liveNow.celebrantName)
    : null;
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });
  const imageY = useTransform(scrollYProgress, [0, 1], ["0%", "14%"]);
  const imageScale = useTransform(scrollYProgress, [0, 1], [1.04, 1.11]);

  return (
    <section
      ref={heroRef}
      className="relative flex min-h-[100svh] w-full flex-col justify-between overflow-hidden bg-ink text-walnut-ink"
    >
      {/* Full-bleed parallax sanctuary photograph */}
      <motion.div
        aria-hidden="true"
        style={prefersReduced ? undefined : { y: imageY, scale: imageScale }}
        className="pointer-events-none absolute inset-0 z-0 will-change-transform"
      >
        <Image
          src="/images/hero-sanctuary.jpg"
          alt={t.home.hero.imageAlt}
          fill
          priority
          fetchPriority="high"
          sizes="100vw"
          className="object-cover object-[64%_42%]"
        />
      </motion.div>

      {/* Calibrated warm architectural scrim + soft bottom optical blur */}
      <div aria-hidden="true" className="hero-editorial-scrim pointer-events-none absolute inset-0 z-[1]" />
      <ProgressiveBlur
        direction="bottom"
        blurLayers={5}
        blurIntensity={0.42}
        className="absolute inset-x-0 bottom-0 z-[2] h-40"
      />

      {/* Row 1: reserved header height */}
      <div aria-hidden="true" className="relative z-10 h-[68px] shrink-0 sm:h-[72px]" />

      {/* Row 2: vertically centered, left-aligned hero content + lower-right live card */}
      <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center gap-8 px-5 py-10 sm:px-8 lg:flex-row lg:items-stretch lg:justify-between lg:gap-10">
        <div className="flex items-center">
          <div className="-mt-6 w-full max-w-xl">
            <p className="font-serif text-base italic tracking-[0.01em] text-walnut-arch sm:text-lg">
              {t.home.hero.eyebrow}
            </p>

            <h1 className="mt-3 font-serif text-[clamp(2.35rem,4.05vw,3.65rem)] font-normal leading-[1.04] tracking-[-0.025em] text-walnut-ink">
              {t.home.hero.title}
            </h1>

            <p className="mt-5 max-w-lg text-base leading-relaxed text-walnut-body/92 sm:text-lg">
              {t.home.hero.subtitle}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <Magnetic intensity={0.18} range={96}>
                <a
                  href="#mass-schedule"
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-walnut-ink px-7 py-3.5 text-sm font-semibold text-ink shadow-lg transition-colors duration-200 hover:bg-brass-wash"
                >
                  <CalendarClock className="h-4 w-4" aria-hidden="true" />
                  <span>{t.home.hero.massScheduleCta}</span>
                </a>
              </Magnetic>

              <Link
                href={localizePath("/live", locale)}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-md border border-walnut-ink/30 bg-ink/75 px-6 py-3.5 text-sm font-semibold text-walnut-ink transition-colors duration-200 hover:border-walnut-ink/60 hover:bg-walnut-ink/15"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>{t.home.hero.watchLiveCta}</span>
              </Link>

              <Link
                href={localizePath("/masses", locale)}
                className="whitespace-nowrap px-3 py-3 text-sm font-medium text-walnut-body underline decoration-brass-soft/80 underline-offset-8 transition-colors hover:text-walnut-ink"
              >
                {t.home.hero.offerIntentionCta}
              </Link>
            </div>
          </div>
        </div>

        <AnimatePresence>
          {liveNow && liveCopy && !liveCardDismissed && (
            <motion.aside
              aria-label={t.home.hero.liveNowBadge}
              initial={prefersReduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
              transition={
                prefersReduced
                  ? { duration: 0 }
                  : { duration: 0.35, ease: [0.22, 1, 0.36, 1] }
              }
              className="w-full max-w-[356px] self-start rounded-xl border border-brass-soft/35 bg-ink/80 p-5 shadow-[0_20px_48px_-12px_rgba(10,7,4,0.72)] backdrop-blur-md transition-colors duration-200 hover:border-brass-soft/55 lg:mb-1 lg:self-end"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex items-center gap-2">
                  <span className="relative flex h-2 w-2" aria-hidden="true">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500/75 motion-reduce:animate-none" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
                  </span>
                  <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-walnut-arch/90">
                    {t.home.hero.liveNowBadge}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setLiveCardDismissed(true)}
                  aria-label={t.home.hero.dismissLiveCardAria}
                  className="-mr-1.5 -mt-1.5 inline-flex h-7 w-7 items-center justify-center rounded-md text-walnut-muted/80 transition-colors hover:bg-walnut-ink/10 hover:text-walnut-ink"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <h2 className="mt-3 font-serif text-[1.35rem] font-normal leading-snug tracking-[-0.015em] text-walnut-ink">
                {liveCopy.heading}
              </h2>
              {liveCopy.subtitle && (
                <p className="mt-1 text-xs leading-relaxed text-walnut-muted">
                  {liveCopy.subtitle}
                </p>
              )}

              <div className="mt-4 border-t border-walnut-ink/12 pt-3.5">
                <Link
                  href={localizePath("/live", locale)}
                  className="group inline-flex w-full items-center gap-2 text-xs font-semibold text-walnut-arch transition-colors hover:text-walnut-ink"
                >
                  <PlayCircle
                    className="h-4 w-4 shrink-0 text-brass-soft transition-colors group-hover:text-walnut-ink"
                    aria-hidden="true"
                  />
                  <span>{t.home.hero.watchLiveLink}</span>
                  <ArrowRight
                    className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>

      {/* Row 3: anchored bottom info bar */}
      <div className="relative z-10 shrink-0 border-t border-walnut-ink/15 bg-ink/80">
        <div className="mx-auto grid max-w-7xl divide-y divide-walnut-ink/12 px-5 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-8">
          <div className="py-3 sm:py-4 sm:pr-6">
            <div className="text-xs font-medium text-walnut-muted">
              {t.home.hero.sundayMassLabel}
            </div>
            <div className="mt-0.5 text-sm font-medium text-walnut-ink">{nextMassLabel}</div>
          </div>

          <div className="hidden py-3 sm:block sm:px-6 sm:py-4">
            <div className="text-xs font-medium text-walnut-muted">
              {t.home.hero.onlineDonationsLabel}
            </div>
            <Link
              href={localizePath("/give", locale)}
              className="mt-0.5 inline-flex min-h-[28px] items-center text-sm font-medium text-walnut-ink transition-colors hover:text-brass-wash"
            >
              {t.home.hero.onlineDonationsValue}
            </Link>
          </div>

          <div className="flex items-center justify-between gap-4 py-3 sm:py-4 sm:pl-6">
            <div>
              <div className="text-xs font-medium text-walnut-muted">
                {t.home.hero.alreadySubmittedLabel}
              </div>
              <Link
                href={localizePath("/track", locale)}
                className="mt-0.5 inline-flex min-h-[28px] items-center gap-1.5 text-sm font-medium text-walnut-arch transition-colors hover:text-walnut-ink"
              >
                <span>{t.home.hero.trackCta}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
            <a
              href="#mass-schedule"
              aria-label={t.home.hero.scrollAriaLabel}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-walnut-ink/25 bg-walnut-ink/10 text-walnut-ink transition-colors hover:border-walnut-ink/55 hover:bg-walnut-ink/20"
            >
              <ArrowDown className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

export function ParishMarqueeBand() {
  const { locale, t } = useLocale();

  return (
    <section
      aria-label={t.home.marquee.ariaLabel}
      className="relative border-b border-chiseled bg-paper py-4"
    >
      <div className="mx-auto flex max-w-7xl items-center gap-4 px-5 sm:px-8">
        <div className="relative min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_5%,black_95%,transparent)]">
          <InfiniteSlider key={locale} gap={40} speed={34} speedOnHover={12}>
            {t.home.marquee.items.map((item) => (
              <span
                key={item}
                className="flex shrink-0 items-center gap-10 whitespace-nowrap font-serif text-base text-ink-secondary sm:text-[17px]"
              >
                <span>{item}</span>
                <span aria-hidden="true" className="text-brass">
                  ✦
                </span>
              </span>
            ))}
          </InfiniteSlider>
        </div>
      </div>
    </section>
  );
}

export function MassScheduleSpread({ schedules }: { schedules: HomeMassSchedule[] }) {
  const { locale, t } = useLocale();
  const [filter, setFilter] = useState<"all" | "sunday" | "weekday">("all");

  const filterTabs = [
    { id: "all", label: t.home.massSpread.tabs.all },
    { id: "sunday", label: t.home.massSpread.tabs.sunday },
    { id: "weekday", label: t.home.massSpread.tabs.weekday },
  ] as const;

  const activeIndex = filterTabs.findIndex((tItem) => tItem.id === filter);

  const groupedLists = useMemo(() => {
    const sunday = schedules.filter((s) => s.dayOfWeek === 0);
    const weekday = schedules.filter((s) => s.dayOfWeek !== 0);
    return [schedules, sunday, weekday];
  }, [schedules]);

  const currentCount = groupedLists[activeIndex]?.length ?? 0;

  return (
    <section id="mass-schedule" className="mx-auto max-w-7xl px-5 py-24 sm:px-8 sm:py-32">
      <div className="grid gap-14 lg:grid-cols-12 lg:items-start">
        <div className="space-y-8 lg:sticky lg:top-28 lg:col-span-5">
          <InView>
            <p className="font-serif text-sm italic text-brass-deep">{t.home.massSpread.eyebrow}</p>
            <h2 className="mt-2 font-serif text-4xl font-normal leading-[1.05] tracking-[-0.025em] text-ink sm:text-5xl">
              {t.home.massSpread.title}
            </h2>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-stone sm:text-base">
              {t.home.massSpread.descriptionBeforePht}
              <span className="font-medium text-ink">{t.home.massSpread.descriptionPht}</span>
              {t.home.massSpread.descriptionAfterPht}
            </p>
          </InView>

          <InView transition={{ duration: 0.75, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}>
            <div className="group relative aspect-[4/4.2] w-full overflow-hidden rounded-3xl border border-chiseled bg-ink shadow-md">
              <Image
                src="/images/liturgy-altar.jpg"
                alt={t.home.massSpread.altarImageAlt}
                fill
                sizes="(min-width: 1024px) 40vw, 100vw"
                className="object-cover"
              />
              <div aria-hidden="true" className="photo-card-scrim pointer-events-none absolute inset-0" />
              <ProgressiveBlur
                direction="bottom"
                blurLayers={5}
                blurIntensity={0.45}
                className="absolute inset-x-0 bottom-0 h-40"
              />
              <div className="absolute inset-x-0 bottom-0 z-10 p-6 text-walnut-ink">
                <p className="font-serif text-xl font-normal leading-snug">
                  {t.home.massSpread.altarCaption}
                </p>
                <div className="mt-4 flex flex-wrap gap-2.5">
                  <Link
                    href={localizePath("/masses", locale)}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-walnut-ink px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-brass-wash"
                  >
                    <span>{t.home.massSpread.offerIntentionCta}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  <Link
                    href={localizePath("/live", locale)}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-walnut-ink/35 bg-ink/80 px-4 py-2 text-xs font-semibold text-walnut-ink transition-colors hover:bg-walnut-ink/15"
                  >
                    <span>{t.home.massSpread.watchLiveCta}</span>
                  </Link>
                </div>
              </div>
            </div>
          </InView>
        </div>

        <div className="lg:col-span-7">
          <InView>
            <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
              <div
                role="tablist"
                aria-label={t.home.massSpread.filterAriaLabel}
                className="inline-flex flex-wrap items-center gap-1 rounded-full border border-chiseled bg-paper p-1"
              >
                <AnimatedBackground
                  value={filter}
                  onValueChange={(val) => {
                    if (val === "all" || val === "sunday" || val === "weekday") {
                      setFilter(val);
                    }
                  }}
                  className="rounded-full bg-umber"
                  transition={{ type: "spring", bounce: 0.1, duration: 0.16 }}
                >
                  {filterTabs.map((tab) => {
                    const selected = filter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        data-id={tab.id}
                        className={cn(
                          "whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition-colors",
                          selected ? "text-walnut-ink" : "text-muted-stone hover:text-ink"
                        )}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </AnimatedBackground>
              </div>

              <span className="text-xs font-medium text-muted-stone tabular-nums">
                {interpolate(
                  currentCount === 1
                    ? t.home.massSpread.countSingular
                    : t.home.massSpread.countPlural,
                  { count: currentCount }
                )}
              </span>
            </div>

            <TransitionPanel activeIndex={activeIndex}>
              {groupedLists.map((list, idx) => (
                <div key={idx}>
                  {list.length === 0 ? (
                    <div className="rounded-3xl border border-dashed border-chiseled bg-paper p-12 text-center text-sm text-muted-stone">
                      {schedules.length === 0
                        ? t.home.massSpread.emptyInitial
                        : t.home.massSpread.emptyFiltered}
                    </div>
                  ) : (
                    <div className="divide-y divide-chiseled border-y border-chiseled">
                      {list.map((s) => (
                        <div
                          key={s.id}
                          className="group flex flex-wrap items-center justify-between gap-4 px-2 py-6 transition-colors duration-300 hover:bg-paper/80 sm:px-5"
                        >
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span className="font-serif text-xl font-medium text-ink sm:text-2xl">
                                {s.dayOfWeek !== null
                                  ? formatDayOfWeek(s.dayOfWeek, locale)
                                  : s.specialDate ?? t.home.massSpread.specialLabel}
                              </span>
                              <span className="rounded-full border border-chiseled bg-limestone px-2.5 py-0.5 text-[11px] font-medium text-muted-stone">
                                {formatMassLanguage(s.language, locale)}
                              </span>
                              {s.isLivestreamed && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-crimson/25 bg-crimson-wash px-2.5 py-0.5 text-[11px] font-medium text-crimson-deep">
                                  <span className="h-1.5 w-1.5 rounded-full bg-crimson" aria-hidden="true" />
                                  {t.home.massSpread.livestreamedBadge}
                                </span>
                              )}
                            </div>
                            <p className="text-sm text-muted-stone">
                              {localizeMassScheduleTitle(s.title, locale)}
                            </p>
                          </div>

                          <div className="tabular-nums font-serif text-2xl font-normal text-umber transition-transform duration-300 group-hover:translate-x-1 sm:text-3xl">
                            {formatTime24To12h(s.startTimePht)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </TransitionPanel>

            <div className="mt-8 grid gap-5 rounded-3xl border border-chiseled bg-paper p-6 sm:grid-cols-2 sm:p-7">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-brass-deep">
                  {t.home.massSpread.intentionsCardTitle}
                </div>
                <p className="text-sm leading-relaxed text-muted-stone">
                  {t.home.massSpread.intentionsCardBody}
                </p>
              </div>
              <div className="flex flex-col justify-between gap-4 border-t border-parchment pt-4 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-olive">
                    {t.home.massSpread.officeDeskTitle}
                  </div>
                  <p className="text-sm leading-relaxed text-muted-stone">
                    {t.home.massSpread.officeDeskBody}
                  </p>
                </div>
                <Link
                  href={localizePath("/masses", locale)}
                  className="inline-flex min-h-[28px] w-fit items-center gap-1.5 py-1 text-xs font-semibold text-umber underline decoration-brass underline-offset-4 transition-colors hover:text-ink"
                >
                  <span>{t.home.massSpread.scheduleIntentionCta}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </InView>
        </div>
      </div>
    </section>
  );
}

export function ParishJournalAndMinistriesSpread({
  posts,
  ministries,
}: {
  posts: HomeBlogPreview[];
  ministries: HomeMinistryPreview[];
}) {
  const { locale, t } = useLocale();
  const blogCategoryLabels = t.common.blogCategories as Record<string, string>;
  const ministryCategoryLabels = t.common.ministryShortCategories as Record<string, string>;

  return (
    <section className="border-t border-chiseled bg-paper py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <InView>
          <div className="flex flex-wrap items-end justify-between gap-6 border-b border-chiseled pb-8">
            <div>
              <p className="font-serif text-sm italic text-brass-deep">
                {t.home.journalAndMinistries.eyebrow}
              </p>
              <h2 className="mt-2 font-serif text-4xl font-normal leading-[1.06] tracking-[-0.025em] text-ink sm:text-5xl">
                {t.home.journalAndMinistries.title}
              </h2>
            </div>
            <Link
              href={localizePath("/bulletins", locale)}
              className="inline-flex min-h-[28px] items-center gap-2 border-b border-umber py-1 text-xs font-semibold text-umber transition-colors hover:text-ink"
            >
              <span>{t.home.journalAndMinistries.viewAllBulletins}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </InView>

        {posts.length > 0 && (
          <AnimatedGroup
            preset="blur-slide"
            className="mt-10 grid gap-8 md:grid-cols-3"
            itemClassName="flex"
          >
            {posts.map((rawPost) => {
              const post = localizeBlogPost(rawPost, locale);
              return (
              <Link
                key={post.id}
                href={localizePath(`/bulletins/${post.slug}`, locale)}
                className="group flex w-full flex-col justify-between"
              >
                <div>
                  <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-chiseled bg-ink">
                    <Image
                      src={post.coverImage || "/images/hero-sanctuary.jpg"}
                      alt={post.title}
                      fill
                      sizes="(min-width: 768px) 31vw, 100vw"
                      className="object-cover"
                    />
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2 text-xs text-muted-stone">
                    <span className="font-medium text-brass-deep">
                      {blogCategoryLabels[post.category] ?? post.category}
                    </span>
                    <time dateTime={post.publishedAtIso} className="tabular-nums">
                      {formatLocalizedDate(post.publishedAtIso, locale, "short")}
                    </time>
                  </div>
                  <h3 className="mt-2 font-serif text-2xl font-normal leading-snug text-ink transition-colors group-hover:text-umber">
                    {post.title}
                  </h3>
                  <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted-stone">
                    {post.excerpt}
                  </p>
                </div>
                <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-umber">
                  <span>{t.home.journalAndMinistries.readArticle}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
              </Link>
              );
            })}
          </AnimatedGroup>
        )}

        <InView>
          <div className="mt-16 rounded-3xl border border-chiseled bg-limestone p-6 sm:p-10">
            <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
              <div className="space-y-4 lg:col-span-5">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-olive">
                  <Users className="h-4 w-4" aria-hidden="true" />
                  <span>{t.home.journalAndMinistries.ministriesEyebrow}</span>
                </div>
                <h3 className="font-serif text-3xl font-normal leading-tight text-ink">
                  {t.home.journalAndMinistries.ministriesTitle}
                </h3>
                <p className="text-sm leading-relaxed text-muted-stone">
                  {t.home.journalAndMinistries.ministriesBody}
                </p>
                <Link
                  href={localizePath("/ministries", locale)}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-umber px-5 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
                >
                  <span>{t.home.journalAndMinistries.exploreMinistries}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              <div className="divide-y divide-chiseled border-y border-chiseled lg:col-span-7">
                {ministries.map((rawMinistry) => {
                  const m = localizeMinistry(rawMinistry, locale);
                  return (
                  <Link
                    key={m.id}
                    href={localizePath("/ministries", locale)}
                    className="group flex items-center justify-between gap-4 py-4 transition-colors hover:px-2"
                  >
                    <div className="min-w-0">
                      <div className="font-serif text-lg font-medium text-ink transition-colors group-hover:text-umber">
                        {m.name}
                      </div>
                      {m.description && (
                        <p className="mt-0.5 line-clamp-1 text-xs text-muted-stone">
                          {m.description}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 whitespace-nowrap rounded-full border border-chiseled bg-paper px-3 py-1 text-[11px] font-medium text-muted-stone">
                      {ministryCategoryLabels[m.category] ?? m.category}
                    </span>
                  </Link>
                  );
                })}
              </div>
            </div>
          </div>
        </InView>
      </div>
    </section>
  );
}

export function ParishServicesBento() {
  const { locale, t } = useLocale();

  return (
    <section className="border-y border-chiseled bg-travertine py-24 sm:py-32">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <InView>
          <div className="grid gap-6 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <p className="font-serif text-sm italic text-brass-deep">
                {t.home.servicesBento.eyebrow}
              </p>
              <h2 className="mt-2 font-serif text-4xl font-normal leading-[1.05] tracking-[-0.025em] text-ink sm:text-5xl">
                {t.home.servicesBento.title}
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-muted-stone lg:col-span-5 lg:pl-8 sm:text-base">
              {t.home.servicesBento.subtitle}
            </p>
          </div>
        </InView>

        <div className="mt-14 grid gap-6 lg:grid-cols-12">
          <InView className="lg:col-span-7">
            <div className="group relative flex min-h-[470px] h-full flex-col justify-between overflow-hidden rounded-3xl border border-chiseled bg-ink text-walnut-ink shadow-md">
              <Image
                src="/images/parish-courtyard.jpg"
                alt={t.home.servicesBento.giving.courtyardImageAlt}
                fill
                sizes="(min-width: 1024px) 58vw, 100vw"
                className="object-cover"
              />
              <div aria-hidden="true" className="photo-card-scrim pointer-events-none absolute inset-0" />
              <ProgressiveBlur
                direction="bottom"
                blurLayers={6}
                blurIntensity={0.48}
                className="absolute inset-x-0 bottom-0 h-56"
              />

              <div className="relative z-10 flex items-center justify-between p-7 sm:p-9">
                <span className="inline-flex items-center gap-2 rounded-full border border-walnut-ink/25 bg-ink/80 px-3.5 py-1.5 text-xs font-medium text-walnut-ink">
                  <HeartHandshake className="h-3.5 w-3.5 text-brass-wash" aria-hidden="true" />
                  {t.home.servicesBento.giving.badge}
                </span>

                <MorphingDialog>
                  <MorphingDialogTrigger className="rounded-full border border-walnut-ink/25 bg-ink/80 px-3.5 py-1.5 text-xs font-medium text-walnut-ink transition-colors hover:bg-ink">
                    {t.home.servicesBento.giving.channelsButton}
                  </MorphingDialogTrigger>
                  <MorphingDialogContainer>
                    <MorphingDialogContent className="p-6 sm:p-8">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="font-serif text-sm italic text-brass-deep">
                            {t.home.servicesBento.giving.dialogEyebrow}
                          </p>
                          <h3 className="mt-1 font-serif text-2xl font-medium text-ink">
                            {t.home.servicesBento.giving.dialogTitle}
                          </h3>
                        </div>
                        <MorphingDialogClose />
                      </div>
                      <div className="mt-6 space-y-4">
                        {t.home.servicesBento.giving.channels.map((channel) => (
                          <div
                            key={channel.title}
                            className="flex gap-3 rounded-2xl border border-chiseled bg-limestone p-4"
                          >
                            <CheckCircle2
                              className="mt-0.5 h-4 w-4 shrink-0 text-olive"
                              aria-hidden="true"
                            />
                            <div>
                              <div className="text-sm font-semibold text-ink">{channel.title}</div>
                              <p className="mt-0.5 text-xs leading-relaxed text-muted-stone">
                                {channel.detail}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="mt-6 flex justify-end">
                        <Link
                          href={localizePath("/give", locale)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-umber px-5 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
                        >
                          <span>{t.home.servicesBento.giving.dialogCta}</span>
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </MorphingDialogContent>
                  </MorphingDialogContainer>
                </MorphingDialog>
              </div>

              <div className="relative z-10 max-w-xl p-7 pt-20 sm:p-9">
                <h3 className="font-serif text-3xl font-normal leading-tight text-walnut-ink sm:text-4xl">
                  {t.home.servicesBento.giving.headline}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-walnut-body/90 sm:text-base">
                  {t.home.servicesBento.giving.body}
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-4">
                  <Link
                    href={localizePath("/give", locale)}
                    className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-walnut-ink px-6 py-3 text-xs font-semibold text-ink transition-colors hover:bg-brass-wash sm:text-sm"
                  >
                    <span>{t.home.servicesBento.giving.cta}</span>
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </InView>

          <AnimatedGroup
            preset="blur-slide"
            className="flex h-full flex-col gap-6 lg:col-span-5"
            itemClassName="flex flex-1"
          >
            <Link
              href={localizePath("/sacraments", locale)}
              className="group flex w-full flex-1 flex-col justify-between rounded-3xl border border-chiseled bg-paper p-7 transition-colors duration-300 hover:border-brass hover:shadow-md sm:p-8"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-olive">
                    <ScrollText className="h-4 w-4" aria-hidden="true" />
                    {t.home.servicesBento.sacraments.eyebrow}
                  </span>
                  <ArrowUpRight
                    className="h-4 w-4 text-ash-stone transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-umber"
                    aria-hidden="true"
                  />
                </div>
                <h3 className="mt-5 font-serif text-2xl font-normal leading-snug text-ink sm:text-[1.75rem]">
                  {t.home.servicesBento.sacraments.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-muted-stone">
                  {t.home.servicesBento.sacraments.body}
                </p>
              </div>
              <div className="mt-7 flex items-center justify-between border-t border-parchment pt-4 text-xs font-semibold text-umber">
                <span>{t.home.servicesBento.sacraments.cta}</span>
                <span className="text-muted-stone font-normal">
                  {t.home.servicesBento.sacraments.note}
                </span>
              </div>
            </Link>

            <Link
              href={localizePath("/facilities", locale)}
              className="group flex w-full flex-1 flex-col justify-between rounded-3xl border border-chiseled bg-limestone p-7 transition-colors duration-300 hover:border-brass hover:bg-paper hover:shadow-md sm:p-8"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-umber">
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                    {t.home.servicesBento.facilities.eyebrow}
                  </span>
                  <ArrowUpRight
                    className="h-4 w-4 text-ash-stone transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-umber"
                    aria-hidden="true"
                  />
                </div>
                <h3 className="mt-5 font-serif text-2xl font-normal leading-snug text-ink sm:text-[1.75rem]">
                  {t.home.servicesBento.facilities.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-muted-stone">
                  {t.home.servicesBento.facilities.body}
                </p>
              </div>
              <div className="mt-7 flex items-center justify-between border-t border-chiseled pt-4 text-xs font-semibold text-umber">
                <span>{t.home.servicesBento.facilities.cta}</span>
                <span className="text-muted-stone font-normal">
                  {t.home.servicesBento.facilities.note}
                </span>
              </div>
            </Link>
          </AnimatedGroup>
        </div>

        <InView transition={{ duration: 0.65, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}>
          <div className="mt-8 rounded-3xl border border-chiseled bg-paper p-6 shadow-xs sm:p-8">
            <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-5">
                <div className="flex items-center gap-2 text-xs font-semibold text-brass-deep">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>{t.home.servicesBento.quickTrack.eyebrow}</span>
                </div>
                <h3 className="mt-1.5 font-serif text-2xl font-normal text-ink">
                  {t.home.servicesBento.quickTrack.title}
                </h3>
                <p className="mt-1 text-sm text-muted-stone">
                  {t.home.servicesBento.quickTrack.body}
                </p>
              </div>
              <div className="lg:col-span-7">
                <EditorialQuickTrackForm />
              </div>
            </div>
          </div>
        </InView>
      </div>
    </section>
  );
}

function EditorialQuickTrackForm() {
  const { locale, t } = useLocale();
  const router = useRouter();
  const { startNavigation } = useNavigationPending();
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = code.trim();
    const rawTarget = trimmed ? `/track?code=${encodeURIComponent(trimmed)}` : "/track";
    const target = localizePath(rawTarget, locale);
    setChecking(true);
    startNavigation(target);
    router.push(target);
  }

  return (
    <form onSubmit={onSubmit} className="flex w-full flex-col gap-2.5 sm:flex-row">
      <div className="relative flex-1">
        <Search
          className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ash-stone"
          aria-hidden="true"
        />
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder={t.home.servicesBento.quickTrack.placeholder}
          aria-label={t.home.servicesBento.quickTrack.ariaLabel}
          className="w-full rounded-full border border-chiseled bg-limestone py-3.5 pl-11 pr-5 text-sm text-ink placeholder:text-ash-stone focus:bg-paper"
        />
      </div>
      <button
        type="submit"
        disabled={checking}
        className="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-umber px-6 py-3.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60 sm:text-sm"
      >
        {checking && <Spinner className="h-3.5 w-3.5" />}
        <span>
          {checking
            ? t.home.servicesBento.quickTrack.checking
            : t.home.servicesBento.quickTrack.submit}
        </span>
        {!checking && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
      </button>
    </form>
  );
}

export function ParishTrustAccordion() {
  const { locale, t } = useLocale();

  return (
    <section className="mx-auto max-w-7xl px-5 py-24 sm:px-8 sm:py-32">
      <div className="grid gap-12 lg:grid-cols-12 lg:items-start">
        <InView className="lg:col-span-5">
          <p className="font-serif text-sm italic text-brass-deep">{t.home.trustAccordion.eyebrow}</p>
          <h2 className="mt-2 font-serif text-4xl font-normal leading-[1.06] tracking-[-0.025em] text-ink sm:text-5xl">
            {t.home.trustAccordion.title}
          </h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-stone sm:text-base">
            {t.home.trustAccordion.body}
          </p>
          <div className="mt-7">
            <Link
              href={localizePath("/track", locale)}
              className="inline-flex min-h-[28px] items-center gap-2 py-1 text-sm font-semibold text-umber underline decoration-brass underline-offset-8 transition-colors hover:text-ink"
            >
              <span>{t.home.trustAccordion.verifyLink}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </InView>

        <InView className="lg:col-span-7">
          <Accordion
            defaultValue="no-login"
            className="divide-y divide-chiseled border-y border-chiseled"
          >
            {t.home.trustAccordion.faqs.map((item) => (
              <AccordionItem key={item.id} value={item.id} className="py-1">
                <AccordionTrigger className="py-5 text-left transition-colors hover:text-umber">
                  <span className="pr-6 font-serif text-xl font-normal text-ink sm:text-2xl">
                    {item.question}
                  </span>
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-chiseled bg-paper text-umber transition-transform duration-300 group-data-[expanded]:rotate-45 group-data-[expanded]:border-umber group-data-[expanded]:bg-umber group-data-[expanded]:text-walnut-ink">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </span>
                </AccordionTrigger>
                <AccordionContent>
                  <p className="pb-6 pr-8 text-sm leading-relaxed text-muted-stone sm:text-base">
                    {item.answer}
                  </p>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </InView>
      </div>
    </section>
  );
}

export function ClosingSanctuaryBand() {
  const { locale, t } = useLocale();

  return (
    <section className="relative overflow-hidden bg-ink text-walnut-ink">
      <Image
        src="/images/chapel-evening.jpg"
        alt={t.home.closingBand.imageAlt}
        fill
        sizes="100vw"
        className="object-cover object-center opacity-55"
      />
      <div aria-hidden="true" className="closing-sanctuary-scrim pointer-events-none absolute inset-0" />
      <Spotlight size={420} />

      <div className="relative z-10 mx-auto max-w-4xl px-5 py-24 text-center sm:px-8 sm:py-32">
        <InView>
          <p className="font-serif text-base italic text-walnut-arch">
            {t.home.closingBand.eyebrow}
          </p>
          <h2 className="mt-3 font-serif text-4xl font-normal leading-[1.06] tracking-[-0.025em] text-walnut-ink sm:text-5xl lg:text-6xl">
            {t.home.closingBand.title}
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-sm leading-relaxed text-walnut-body/90 sm:text-base">
            {t.home.closingBand.body}
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3.5">
            <Magnetic intensity={0.16} range={90}>
              <Link
                href={localizePath("/live", locale)}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-brass-soft px-7 py-3.5 text-sm font-semibold text-ink transition-colors hover:bg-brass-wash"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>{t.home.closingBand.watchLiveCta}</span>
              </Link>
            </Magnetic>
            <Link
              href={localizePath("/give", locale)}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-walnut-ink/30 bg-ink/80 px-7 py-3.5 text-sm font-semibold text-walnut-ink transition-colors hover:border-brass-soft hover:bg-walnut-ink/15"
            >
              <span>{t.home.closingBand.donateCta}</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </InView>
      </div>
    </section>
  );
}
