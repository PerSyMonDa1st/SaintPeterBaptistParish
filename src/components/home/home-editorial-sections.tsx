"use client";

import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  HeartHandshake,
  Pause,
  Play,
  Plus,
  Radio,
  ScrollText,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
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
  TextEffect,
  TransitionPanel,
} from "@/components/motion-primitives";
import { useNavigationPending } from "@/components/ui/navigation-progress";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export interface HomeLiveSession {
  id: string;
  title: string;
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

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function formatTime12h(time24: string): string {
  const [hourStr = "0", minuteStr = "00"] = time24.split(":");
  const hour = Number(hourStr);
  if (!Number.isFinite(hour)) return time24.slice(0, 5);
  const period = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}:${minuteStr} ${period}`;
}

const MARQUEE_ITEMS = [
  "Old Moriones, Ocampo, Camarines Sur",
  "Sunday & Weekday Masses",
  "Online Donations (GCash & QR Ph)",
  "Baptism, Wedding & Certificate Requests",
  "Official Parish Receipts",
  "YouTube & Facebook Live Mass",
  "Walk-In & Online Parish Office",
] as const;

const BLOG_CATEGORY_LABELS: Record<string, string> = {
  HOMILY: "Homily & Reflection",
  PARISH_NEWS: "Parish News",
  FORMATION: "Faith Formation",
  MINISTRY_STORY: "Ministry Story",
  ANNOUNCEMENT: "Announcement",
};

const MINISTRY_CATEGORY_LABELS: Record<string, string> = {
  LITURGICAL: "Liturgical",
  SOCIAL_ACTION: "Social Action",
  YOUTH: "Youth",
  FORMATION: "Formation",
  FINANCE_ADMIN: "Parish Finance",
};

const TRUST_FAQS = [
  {
    id: "no-login",
    question: "Do parishioners need to create an account or password?",
    answer:
      "No. You can request a Mass intention, book a sacrament or certificate, reserve a parish hall, or send a donation without creating an account. Each submission gives you a tracking code to check updates anytime.",
  },
  {
    id: "payments",
    question: "How are GCash and QR Ph transfers verified?",
    answer:
      "Send your offering via GCash or our MariBank InstaPay / QR Ph code and attach your screenshot on the Donate page. Our parish office verifies transfers during office hours, after which you can download your Official Receipt PDF.",
  },
  {
    id: "privacy",
    question: "Are sacramental documents and PSA records kept private?",
    answer:
      "Yes. Uploaded PSA certificates and valid IDs are stored securely and can only be viewed by authorized parish office staff handling your request.",
  },
  {
    id: "offline-sync",
    question: "Can I still visit the parish office in person?",
    answer:
      "Yes. Our parish office in Old Moriones, Ocampo serves walk-in parishioners every day, even when the internet is down. Walk-in receipts and bookings sync automatically once the connection returns.",
  },
] as const;

const GIVING_CHANNELS = [
  {
    title: "GCash Express Send (0994 301 6583)",
    detail: "Send directly via GCash and upload your confirmation screenshot for Official Receipt issuance.",
  },
  {
    title: "MariBank · InstaPay / QR Ph",
    detail: "Scan our parish QR code from MariBank, GCash, Maya, BDO, BPI, LandBank, or any InstaPay bank app.",
  },
  {
    title: "Regular Monthly Pledges",
    detail:
      "Set up weekly, monthly, quarterly, or yearly support for the parish, maintenance, or Caritas.",
  },
  {
    title: "Official Parish Receipt",
    detail:
      "Every confirmed donation in PHP includes a downloadable PDF receipt with QR verification.",
  },
] as const;

export function HeroSanctuary({
  liveNow,
  nextMassLabel,
}: {
  liveNow: HomeLiveSession | null;
  nextMassLabel: string;
}) {
  const heroRef = useRef<HTMLElement | null>(null);
  const prefersReduced = useReducedMotion();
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
          alt="Sunlit stone arches and dark timber pews inside San Pedro Bautista Parish"
          fill
          priority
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

      {/* Row 2: vertically centered, left-aligned hero content + top-right diocesan crest on desktop */}
      <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center px-5 py-10 sm:px-8">
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="mb-5 inline-flex w-fit items-center gap-3 lg:absolute lg:right-8 lg:top-8 lg:mb-0 lg:flex-row-reverse lg:rounded-2xl lg:border lg:border-walnut-ink/15 lg:bg-ink/55 lg:px-4 lg:py-2.5 lg:backdrop-blur-md"
        >
          <Image
            src="/images/archdiocese-of-caceres-logo.png"
            alt="Archdiocese of Caceres coat of arms"
            width={40}
            height={56}
            priority
            className="h-11 w-auto shrink-0 drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)] lg:h-12"
          />
          <span className="border-l border-walnut-ink/25 pl-3 font-serif text-sm tracking-[0.02em] text-walnut-arch sm:text-base lg:border-l-0 lg:border-r lg:pl-0 lg:pr-3 lg:text-right lg:text-walnut-ink/95">
            Archdiocese of Caceres
          </span>
        </motion.div>

        <div className="w-full max-w-xl lg:-mt-6">
          {liveNow && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              className="mb-6 inline-flex w-fit flex-wrap items-center gap-3 rounded-md border border-walnut-ink/20 bg-ink/85 py-1.5 pl-2 pr-4"
            >
              <span className="inline-flex items-center gap-1.5 rounded-sm bg-crimson px-2.5 py-1 text-xs font-semibold text-walnut-ink">
                <Radio className="h-3 w-3 animate-pulse" aria-hidden="true" />
                Live Now
              </span>
              <span className="text-xs font-medium text-walnut-ink sm:text-sm">{liveNow.title}</span>
              <Link
                href="/live"
                className="whitespace-nowrap text-xs font-semibold text-brass-wash underline decoration-brass-soft underline-offset-4 transition-colors hover:text-walnut-ink"
              >
                Watch Live
              </Link>
            </motion.div>
          )}

          <TextEffect
            as="h1"
            per="word"
            preset="fade-in-blur"
            delay={0.02}
            speedReveal={1.4}
            className="font-serif text-[clamp(2.35rem,4.05vw,3.65rem)] font-normal leading-[1.04] tracking-[-0.025em] text-walnut-ink"
          >
            Welcome to San Pedro Bautista Parish
          </TextEffect>

          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
            className="mt-5 max-w-lg text-base leading-relaxed text-walnut-body/92 sm:text-lg"
          >
            Join Mass live, request intentions, or schedule sacraments online.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="mt-8 flex flex-wrap items-center gap-3.5"
          >
            <Magnetic intensity={0.18} range={96}>
              <a
                href="#mass-schedule"
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-walnut-ink px-7 py-3.5 text-sm font-semibold text-ink shadow-lg transition-colors duration-200 hover:bg-brass-wash"
              >
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
                <span>Mass Schedule</span>
              </a>
            </Magnetic>

            <Link
              href="/live"
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-md border border-walnut-ink/30 bg-ink/75 px-6 py-3.5 text-sm font-semibold text-walnut-ink transition-colors duration-200 hover:border-walnut-ink/60 hover:bg-walnut-ink/15"
            >
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span>Watch Live Mass</span>
            </Link>

            <Link
              href="/masses"
              className="whitespace-nowrap px-3 py-3 text-sm font-medium text-walnut-body underline decoration-brass-soft/80 underline-offset-8 transition-colors hover:text-walnut-ink"
            >
              Offer Mass Intention
            </Link>
          </motion.div>
        </div>
      </div>

      {/* Row 3: anchored bottom info bar */}
      <div className="relative z-10 shrink-0 border-t border-walnut-ink/15 bg-ink/80">
        <div className="mx-auto grid max-w-7xl divide-y divide-walnut-ink/12 px-5 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-8">
          <div className="py-3 sm:py-4 sm:pr-6">
            <div className="text-xs font-medium text-walnut-muted">
              Sunday Mass
            </div>
            <div className="mt-0.5 text-sm font-medium text-walnut-ink">{nextMassLabel}</div>
          </div>

          <div className="hidden py-3 sm:block sm:px-6 sm:py-4">
            <div className="text-xs font-medium text-walnut-muted">
              Online Donations
            </div>
            <Link
              href="/give"
              className="mt-0.5 inline-block text-sm font-medium text-walnut-ink transition-colors hover:text-brass-wash"
            >
              GCash, QR Ph &amp; Official Receipts
            </Link>
          </div>

          <div className="flex items-center justify-between gap-4 py-3 sm:py-4 sm:pl-6">
            <div>
              <div className="text-xs font-medium text-walnut-muted">
                Already submitted?
              </div>
              <Link
                href="/track"
                className="mt-0.5 inline-flex items-center gap-1.5 text-sm font-medium text-walnut-arch transition-colors hover:text-walnut-ink"
              >
                <span>Track Request or Receipt</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
            <a
              href="#mass-schedule"
              aria-label="Scroll to weekly Mass schedule"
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
  const [paused, setPaused] = useState(false);

  return (
    <section
      aria-label="Parish ministries and services"
      className="relative border-b border-chiseled bg-paper py-4"
    >
      <div className="mx-auto flex max-w-7xl items-center gap-4 px-5 sm:px-8">
        <div className="relative min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_5%,black_95%,transparent)]">
          <InfiniteSlider gap={40} speed={34} speedOnHover={12} paused={paused}>
            {MARQUEE_ITEMS.map((item) => (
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

        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-pressed={paused}
          aria-label={paused ? "Resume services marquee" : "Pause services marquee"}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-chiseled bg-limestone px-3 py-1.5 text-xs font-medium text-muted-stone transition-colors hover:border-brass hover:text-ink"
        >
          {paused ? (
            <>
              <Play className="h-3 w-3 fill-current" aria-hidden="true" />
              <span>Play</span>
            </>
          ) : (
            <>
              <Pause className="h-3 w-3" aria-hidden="true" />
              <span>Pause</span>
            </>
          )}
        </button>
      </div>
    </section>
  );
}

export function MassScheduleSpread({ schedules }: { schedules: HomeMassSchedule[] }) {
  const [filter, setFilter] = useState<"all" | "sunday" | "weekday">("all");

  const filterTabs = [
    { id: "all", label: "All Masses" },
    { id: "sunday", label: "Sunday" },
    { id: "weekday", label: "Weekdays & Saturday" },
  ] as const;

  const activeIndex = filterTabs.findIndex((t) => t.id === filter);

  const groupedLists = useMemo(() => {
    const sunday = schedules.filter((s) => s.dayOfWeek === 0);
    const weekday = schedules.filter((s) => s.dayOfWeek !== 0);
    return [schedules, sunday, weekday];
  }, [schedules]);

  return (
    <section id="mass-schedule" className="mx-auto max-w-7xl px-5 py-24 sm:px-8 sm:py-32">
      <div className="grid gap-14 lg:grid-cols-12 lg:items-start">
        <div className="space-y-8 lg:sticky lg:top-28 lg:col-span-5">
          <InView>
            <p className="font-serif text-sm italic text-brass">Mass Times</p>
            <h2 className="mt-2 font-serif text-4xl font-normal leading-[1.05] tracking-[-0.025em] text-ink sm:text-5xl">
              Weekly Mass Schedule
            </h2>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-stone sm:text-base">
              Join us in church at Old Moriones, Ocampo, Camarines Sur or pray with us online. All schedules are in{" "}
              <span className="font-medium text-ink">Philippine Time (PHT)</span>.
            </p>
          </InView>

          <InView transition={{ duration: 0.75, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}>
            <div className="group relative aspect-[4/4.2] w-full overflow-hidden rounded-3xl border border-chiseled bg-ink shadow-md">
              <Image
                src="/images/liturgy-altar.jpg"
                alt="Lit beeswax altar candles in antique hammered brass candlesticks on woven linen"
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
                  Offer a Mass intention for thanksgiving, healing, or a departed loved one.
                </p>
                <div className="mt-4 flex flex-wrap gap-2.5">
                  <Link
                    href="/masses"
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-walnut-ink px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-brass-wash"
                  >
                    <span>Offer a Mass Intention</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/live"
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-walnut-ink/35 bg-ink/80 px-4 py-2 text-xs font-semibold text-walnut-ink transition-colors hover:bg-walnut-ink/15"
                  >
                    <span>Watch Live Mass</span>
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
                aria-label="Filter Mass schedules by day"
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

              <span className="text-xs font-medium text-ash-stone tabular-nums">
                {groupedLists[activeIndex]?.length ?? 0} scheduled{" "}
                {(groupedLists[activeIndex]?.length ?? 0) === 1 ? "Mass" : "Masses"}
              </span>
            </div>

            <TransitionPanel activeIndex={activeIndex}>
              {groupedLists.map((list, idx) => (
                <div key={idx}>
                  {list.length === 0 ? (
                    <div className="rounded-3xl border border-dashed border-chiseled bg-paper p-12 text-center text-sm text-muted-stone">
                      {schedules.length === 0
                        ? "Weekly schedules will appear here once updated by the Parish Office."
                        : "No Masses listed for this day yet."}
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
                                  ? DAYS[s.dayOfWeek]
                                  : s.specialDate ?? "Special"}
                              </span>
                              <span className="rounded-full border border-chiseled bg-limestone px-2.5 py-0.5 text-[11px] font-medium text-muted-stone">
                                {s.language}
                              </span>
                              {s.isLivestreamed && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-crimson/25 bg-crimson-wash px-2.5 py-0.5 text-[11px] font-medium text-crimson-deep">
                                  <span className="h-1.5 w-1.5 rounded-full bg-crimson" aria-hidden="true" />
                                  Livestreamed
                                </span>
                              )}
                            </div>
                            <p className="text-sm text-muted-stone">{s.title}</p>
                          </div>

                          <div className="tabular-nums font-serif text-2xl font-normal text-umber transition-transform duration-300 group-hover:translate-x-1 sm:text-3xl">
                            {formatTime12h(s.startTimePht)}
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
                <div className="text-xs font-semibold text-brass">Mass Intentions</div>
                <p className="text-sm leading-relaxed text-muted-stone">
                  Submit thanksgiving, soul, healing, or anniversary intentions online anytime. Confirmed names are included on the Mass intention sheet.
                </p>
              </div>
              <div className="flex flex-col justify-between gap-4 border-t border-parchment pt-4 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-olive">Parish Office Desk</div>
                  <p className="text-sm leading-relaxed text-muted-stone">
                    Prefer to submit in person? Visit the parish office window before or after Mass.
                  </p>
                </div>
                <Link
                  href="/masses"
                  className="inline-flex w-fit items-center gap-1.5 text-xs font-semibold text-umber underline decoration-brass underline-offset-4 transition-colors hover:text-ink"
                >
                  <span>Schedule a Mass Intention</span>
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
  return (
    <section className="border-t border-chiseled bg-paper py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <InView>
          <div className="flex flex-wrap items-end justify-between gap-6 border-b border-chiseled pb-8">
            <div>
              <p className="font-serif text-sm italic text-brass">Parish Bulletins &amp; Reflections</p>
              <h2 className="mt-2 font-serif text-4xl font-normal leading-[1.06] tracking-[-0.025em] text-ink sm:text-5xl">
                Stories from Our Parish
              </h2>
            </div>
            <Link
              href="/bulletins"
              className="inline-flex items-center gap-2 border-b border-umber pb-1 text-xs font-semibold text-umber transition-colors hover:text-ink"
            >
              <span>Read all parish bulletins</span>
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
            {posts.map((post) => (
              <Link
                key={post.id}
                href={`/bulletins/${post.slug}`}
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
                    <span className="font-medium text-brass">
                      {BLOG_CATEGORY_LABELS[post.category] ?? post.category}
                    </span>
                    <time dateTime={post.publishedAtIso} className="tabular-nums">
                      {new Date(post.publishedAtIso).toLocaleDateString("en-PH", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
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
                  <span>Read article</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
              </Link>
            ))}
          </AnimatedGroup>
        )}

        <InView>
          <div className="mt-16 rounded-3xl border border-chiseled bg-limestone p-6 sm:p-10">
            <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
              <div className="space-y-4 lg:col-span-5">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-olive">
                  <Users className="h-4 w-4" aria-hidden="true" />
                  <span>Active Parish Organizations</span>
                </div>
                <h3 className="font-serif text-3xl font-normal leading-tight text-ink">
                  Serve with our parish ministries
                </h3>
                <p className="text-sm leading-relaxed text-muted-stone">
                  Join a choir, Caritas, youth, or catechetical group serving Old Moriones, Ocampo, and nearby barangays every week.
                </p>
                <Link
                  href="/ministries"
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-umber px-5 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
                >
                  <span>Explore All Ministries</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              <div className="divide-y divide-chiseled border-y border-chiseled lg:col-span-7">
                {ministries.map((m) => (
                  <Link
                    key={m.id}
                    href="/ministries"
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
                      {MINISTRY_CATEGORY_LABELS[m.category] ?? m.category}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </InView>
      </div>
    </section>
  );
}

export function ParishServicesBento() {
  return (
    <section className="border-y border-chiseled bg-travertine py-24 sm:py-32">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <InView>
          <div className="grid gap-6 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <p className="font-serif text-sm italic text-brass">Parish Office Services</p>
              <h2 className="mt-2 font-serif text-4xl font-normal leading-[1.05] tracking-[-0.025em] text-ink sm:text-5xl">
                Online Services &amp; Parish Desk
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-muted-stone lg:col-span-5 lg:pl-8 sm:text-base">
              Online requests, donations, and bookings go straight to the same records our parish office uses every day.
            </p>
          </div>
        </InView>

        <div className="mt-14 grid gap-6 lg:grid-cols-12">
          <InView className="lg:col-span-7">
            <div className="group relative flex min-h-[470px] h-full flex-col justify-between overflow-hidden rounded-3xl border border-chiseled bg-ink text-walnut-ink shadow-md">
              <Image
                src="/images/parish-courtyard.jpg"
                alt="Sunlit stone cloister arcade and open wooden sanctuary doors of the parish"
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
                  Online Donations
                </span>

                <MorphingDialog>
                  <MorphingDialogTrigger className="rounded-full border border-walnut-ink/25 bg-ink/80 px-3.5 py-1.5 text-xs font-medium text-walnut-ink transition-colors hover:bg-ink">
                    Donation channels
                  </MorphingDialogTrigger>
                  <MorphingDialogContainer>
                    <MorphingDialogContent className="p-6 sm:p-8">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="font-serif text-sm italic text-brass">
                            Official Parish Channels
                          </p>
                          <h3 className="mt-1 font-serif text-2xl font-medium text-ink">
                            Ways to support the parish
                          </h3>
                        </div>
                        <MorphingDialogClose />
                      </div>
                      <div className="mt-6 space-y-4">
                        {GIVING_CHANNELS.map((channel) => (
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
                          href="/give"
                          className="inline-flex items-center gap-1.5 rounded-full bg-umber px-5 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
                        >
                          <span>Go to Online Donations</span>
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </MorphingDialogContent>
                  </MorphingDialogContainer>
                </MorphingDialog>
              </div>

              <div className="relative z-10 max-w-xl p-7 pt-20 sm:p-9">
                <h3 className="font-serif text-3xl font-normal leading-tight text-walnut-ink sm:text-4xl">
                  Support parish life, church upkeep, and Caritas outreach
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-walnut-body/90 sm:text-base">
                  Donate via GCash, MariBank QR Ph, bank transfer, or a regular monthly pledge. Every confirmed donation receives an Official Receipt in PHP.
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-4">
                  <Link
                    href="/give"
                    className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-walnut-ink px-6 py-3 text-xs font-semibold text-ink transition-colors hover:bg-brass-wash sm:text-sm"
                  >
                    <span>Donate Online</span>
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
              href="/sacraments"
              className="group flex w-full flex-1 flex-col justify-between rounded-3xl border border-chiseled bg-paper p-7 transition-colors duration-300 hover:border-brass hover:shadow-md sm:p-8"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-olive">
                    <ScrollText className="h-4 w-4" aria-hidden="true" />
                    Sacraments &amp; Certificates
                  </span>
                  <ArrowUpRight
                    className="h-4 w-4 text-ash-stone transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-umber"
                    aria-hidden="true"
                  />
                </div>
                <h3 className="mt-5 font-serif text-2xl font-normal leading-snug text-ink sm:text-[1.75rem]">
                  Sacraments &amp; Certificates
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-muted-stone">
                  Book Baptism, Wedding, Confirmation, Funeral, or Anointing, or request certified church certificates online.
                </p>
              </div>
              <div className="mt-7 flex items-center justify-between border-t border-parchment pt-4 text-xs font-semibold text-umber">
                <span>Request sacrament or certificate</span>
                <span className="text-ash-stone font-normal">Private document uploads</span>
              </div>
            </Link>

            <Link
              href="/facilities"
              className="group flex w-full flex-1 flex-col justify-between rounded-3xl border border-chiseled bg-limestone p-7 transition-colors duration-300 hover:border-brass hover:bg-paper hover:shadow-md sm:p-8"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-umber">
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                    Church &amp; Parish Hall
                  </span>
                  <ArrowUpRight
                    className="h-4 w-4 text-ash-stone transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-umber"
                    aria-hidden="true"
                  />
                </div>
                <h3 className="mt-5 font-serif text-2xl font-normal leading-snug text-ink sm:text-[1.75rem]">
                  Events &amp; Parish Halls
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-muted-stone">
                  See upcoming parish events and request the Main Church, Parish Hall, or Adoration Chapel for gatherings.
                </p>
              </div>
              <div className="mt-7 flex items-center justify-between border-t border-chiseled pt-4 text-xs font-semibold text-umber">
                <span>View calendar &amp; reserve hall</span>
                <span className="text-ash-stone font-normal">Checked by office staff</span>
              </div>
            </Link>
          </AnimatedGroup>
        </div>

        <InView transition={{ duration: 0.65, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}>
          <div className="mt-8 rounded-3xl border border-chiseled bg-paper p-6 shadow-xs sm:p-8">
            <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-5">
                <div className="flex items-center gap-2 text-xs font-semibold text-brass">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Track Your Request</span>
                </div>
                <h3 className="mt-1.5 font-serif text-2xl font-normal text-ink">
                  Track a Request or Official Receipt
                </h3>
                <p className="mt-1 text-sm text-muted-stone">
                  Enter your tracking code to check approval updates or download your Official Receipt PDF.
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
  const router = useRouter();
  const { startNavigation } = useNavigationPending();
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = code.trim();
    const target = trimmed ? `/track?code=${encodeURIComponent(trimmed)}` : "/track";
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
          placeholder="Enter code (SPBP-XXXX-XXXX-XXXX-XXXX)"
          aria-label="Tracking code"
          className="w-full rounded-full border border-chiseled bg-limestone py-3.5 pl-11 pr-5 text-sm text-ink placeholder:text-ash-stone focus:bg-paper"
        />
      </div>
      <button
        type="submit"
        disabled={checking}
        className="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-umber px-6 py-3.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60 sm:text-sm"
      >
        {checking && <Spinner className="h-3.5 w-3.5" />}
        <span>{checking ? "Checking..." : "Check Status"}</span>
        {!checking && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
      </button>
    </form>
  );
}

export function ParishTrustAccordion() {
  return (
    <section className="mx-auto max-w-7xl px-5 py-24 sm:px-8 sm:py-32">
      <div className="grid gap-12 lg:grid-cols-12 lg:items-start">
        <InView className="lg:col-span-5">
          <p className="font-serif text-sm italic text-brass">Common Questions</p>
          <h2 className="mt-2 font-serif text-4xl font-normal leading-[1.06] tracking-[-0.025em] text-ink sm:text-5xl">
            How the Parish Office Works Online
          </h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-stone sm:text-base">
            Whether you live in Old Moriones, Ocampo or work abroad, your online requests are handled by the same parish office staff who serve walk-in families.
          </p>
          <div className="mt-7">
            <Link
              href="/track"
              className="inline-flex items-center gap-2 text-sm font-semibold text-umber underline decoration-brass underline-offset-8 transition-colors hover:text-ink"
            >
              <span>Verify an Official Receipt or Tracking Code</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </InView>

        <InView className="lg:col-span-7">
          <Accordion
            defaultValue="no-login"
            className="divide-y divide-chiseled border-y border-chiseled"
          >
            {TRUST_FAQS.map((item) => (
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
  return (
    <section className="relative overflow-hidden bg-ink text-walnut-ink">
      <Image
        src="/images/chapel-evening.jpg"
        alt="Rows of flickering votive candles inside the historic stone side chapel at dusk"
        fill
        sizes="100vw"
        className="object-cover object-center opacity-55"
      />
      <div aria-hidden="true" className="closing-sanctuary-scrim pointer-events-none absolute inset-0" />
      <Spotlight size={420} />

      <div className="relative z-10 mx-auto max-w-4xl px-5 py-24 text-center sm:px-8 sm:py-32">
        <InView>
          <p className="font-serif text-base italic text-walnut-arch">
            San Pedro Bautista Parish, Old Moriones, Ocampo
          </p>
          <h2 className="mt-3 font-serif text-4xl font-normal leading-[1.06] tracking-[-0.025em] text-walnut-ink sm:text-5xl lg:text-6xl">
            Pray with our parish, wherever you are
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-sm leading-relaxed text-walnut-body/90 sm:text-base">
            Watch Mass live online, offer a prayer intention for the next celebration, or support our parish ministries.
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3.5">
            <Magnetic intensity={0.16} range={90}>
              <Link
                href="/live"
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-brass-soft px-7 py-3.5 text-sm font-semibold text-ink transition-colors hover:bg-brass-wash"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Watch Live Mass</span>
              </Link>
            </Magnetic>
            <Link
              href="/give"
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-walnut-ink/30 bg-ink/80 px-7 py-3.5 text-sm font-semibold text-walnut-ink transition-colors hover:border-brass-soft hover:bg-walnut-ink/15"
            >
              <span>Donate Online</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </InView>
      </div>
    </section>
  );
}
