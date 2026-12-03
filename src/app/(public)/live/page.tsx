"use client";

import { ArrowUpRight, CalendarClock, ChevronDown, Play, Radio, Video } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { GiveForms } from "@/components/giving/give-forms";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import {
  Disclosure,
  DisclosureContent,
  DisclosureTrigger,
  InView,
  Magnetic,
} from "@/components/motion-primitives";
import { Card, StatusBadge } from "@/components/ui/card";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { localizeBroadcastPlatform } from "@/i18n/content-overlays";
import { useLocale } from "@/i18n/context";
import { formatLocalizedDate, formatStatusLabel, interpolate } from "@/i18n/format";
import { getCached, setCached } from "@/lib/client-cache";

interface StreamSession {
  id: string;
  title: string;
  platform: string;
  embedUrl: string;
  scheduledStartAt: string;
  status: string;
  celebrantName: string | null;
}

interface LivestreamCacheData {
  liveNow: StreamSession | null;
  archived: StreamSession[];
}

const LIVESTREAM_CACHE_KEY = "public:livestream";

export default function LiveStreamHubPage() {
  const { locale, t } = useLocale();
  const toast = useToast();
  const initialCached = getCached<LivestreamCacheData>(LIVESTREAM_CACHE_KEY);

  const [liveNow, setLiveNow] = useState<StreamSession | null>(() => initialCached?.liveNow ?? null);
  const [archived, setArchived] = useState<StreamSession[]>(() => initialCached?.archived ?? []);
  const [loadingStream, setLoadingStream] = useState(initialCached === undefined);
  const [refreshingStream, setRefreshingStream] = useState(false);
  const [showDonate, setShowDonate] = useState(false);

  const [offeredFor, setOfferedFor] = useState("");
  const [requestedByName, setRequestedByName] = useState("");
  const [intentionType, setIntentionType] = useState("THANKSGIVING");
  const [intentionStatus, setIntentionStatus] = useState<string | null>(null);
  const [submittingPrayer, setSubmittingPrayer] = useState(false);

  useEffect(() => {
    const hasCached = getCached<LivestreamCacheData>(LIVESTREAM_CACHE_KEY) !== undefined;
    if (hasCached) {
      setRefreshingStream(true);
    } else {
      setLoadingStream(true);
    }
    fetch("/api/public/livestream")
      .then((r) => r.json())
      .then((d: { liveNow?: StreamSession | null; archived?: StreamSession[] }) => {
        const nextLive = d.liveNow ?? null;
        const nextArchived = d.archived ?? [];
        setLiveNow(nextLive);
        setArchived(nextArchived);
        setCached<LivestreamCacheData>(LIVESTREAM_CACHE_KEY, {
          liveNow: nextLive,
          archived: nextArchived,
        });
      })
      .catch(() => {})
      .finally(() => {
        setLoadingStream(false);
        setRefreshingStream(false);
      });
  }, []);

  async function submitLivePrayer(e: React.FormEvent) {
    e.preventDefault();
    setIntentionStatus(null);
    setSubmittingPrayer(true);
    try {
      const todayPht = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(
        new Date()
      );
      const res = await fetch("/api/public/mass-intentions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetMassDate: todayPht,
          targetMassTime: "09:00",
          intentionType,
          offeredFor,
          requestedByName,
          stipendCentavos: 0,
        }),
      });
      const data = (await res.json()) as { trackingCode?: string; error?: string };
      if (res.ok) {
        const msg = interpolate(t.live.prayerForm.submittedStatus, {
          code: data.trackingCode ?? "",
        });
        setIntentionStatus(msg);
        setOfferedFor("");
        toast.success(msg);
      } else {
        const errMsg = data.error ?? t.live.prayerForm.submitFailed;
        setIntentionStatus(errMsg);
        toast.error(errMsg);
      }
    } catch {
      const errMsg = t.live.prayerForm.networkError;
      setIntentionStatus(errMsg);
      toast.error(errMsg);
    } finally {
      setSubmittingPrayer(false);
    }
  }

  return (
    <div>
      <PublicPageHero
        eyebrow={t.live.hero.eyebrow}
        title={t.live.hero.title}
        description={t.live.hero.description}
        image="/images/liturgy-altar.jpg"
        imageAlt={t.live.hero.imageAlt}
      >
        <div className="flex flex-wrap items-center gap-3.5">
          <Link
            href="/masses"
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-walnut-ink px-6 py-3 text-xs font-semibold text-ink transition-colors hover:bg-brass-wash sm:text-sm"
          >
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.live.hero.viewSchedulesCta}</span>
          </Link>
          <button
            type="button"
            onClick={() => setShowDonate((v) => !v)}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-walnut-ink/30 bg-ink/75 px-6 py-3 text-xs font-semibold text-walnut-ink transition-colors hover:border-walnut-ink/60 hover:bg-walnut-ink/15 sm:text-sm"
          >
            <span>{showDonate ? t.live.hero.hideDonateCta : t.live.hero.showDonateCta}</span>
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-300 ${showDonate ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </PublicPageHero>

      <div className="mx-auto max-w-7xl space-y-10 px-5 py-14 sm:px-8 sm:py-20">
        <Disclosure open={showDonate} onOpenChange={setShowDonate}>
          <DisclosureTrigger className="sr-only">
            {t.live.hero.toggleDonateSr}
          </DisclosureTrigger>
          <DisclosureContent>
            <div className="pb-2">
              <GiveForms />
            </div>
          </DisclosureContent>
        </Disclosure>

        <InView>
          <Card
            eyebrow={liveNow ? t.live.player.eyebrowLive : t.live.player.eyebrowDefault}
            title={liveNow ? liveNow.title : t.live.player.defaultTitle}
            subtitle={
              liveNow
                ? `${interpolate(t.live.player.streamingPrefix, {
                    platform: localizeBroadcastPlatform(liveNow.platform),
                  })}${
                    liveNow.celebrantName
                      ? interpolate(t.live.player.celebrantSuffix, {
                          name: liveNow.celebrantName,
                        })
                      : ""
                  }`
                : t.live.player.defaultSubtitle
            }
            action={
              liveNow ? (
                <StatusBadge status="LIVE" label={formatStatusLabel("LIVE", locale)} />
              ) : refreshingStream && !loadingStream ? (
                <InlineRefreshBadge label={t.live.player.checkingStream} />
              ) : undefined
            }
          >
            {loadingStream ? (
              <SectionLoader label={t.live.player.loadingStatus} rows={4} />
            ) : liveNow ? (
              <div className="aspect-video w-full overflow-hidden rounded-2xl border border-chiseled bg-ink">
                <iframe
                  src={liveNow.embedUrl}
                  title={liveNow.title}
                  className="h-full w-full"
                  allow="autoplay; encrypted-media; picture-in-picture"
                  allowFullScreen
                />
              </div>
            ) : (
              <div className="relative overflow-hidden rounded-2xl border border-chiseled bg-ink px-6 py-16 text-center text-walnut-ink sm:py-24">
                <Image
                  src="/images/chapel-evening.jpg"
                  alt={t.live.player.offlineImageAlt}
                  fill
                  sizes="(min-width: 1024px) 80vw, 100vw"
                  className="object-cover object-center opacity-50"
                />
                <div aria-hidden="true" className="closing-sanctuary-scrim pointer-events-none absolute inset-0" />
                <div className="relative z-10 mx-auto max-w-lg space-y-4">
                  <span className="inline-flex items-center gap-2 rounded-full border border-walnut-ink/25 bg-ink/80 px-3.5 py-1 text-xs font-medium text-walnut-arch">
                    <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.live.player.offlineBadge}
                  </span>
                  <h3 className="font-serif text-2xl font-normal sm:text-3xl">
                    {t.live.player.offlineTitle}
                  </h3>
                  <p className="text-sm leading-relaxed text-walnut-body/90">
                    {t.live.player.offlineBody}
                  </p>
                  <div className="pt-2">
                    <Link
                      href="/masses"
                      className="inline-flex items-center gap-1.5 rounded-full border border-walnut-ink/30 bg-ink/80 px-5 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:border-walnut-ink/60"
                    >
                      <span>{t.live.player.checkMassTimesCta}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </div>
            )}
          </Card>
        </InView>

        <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
          <InView className="lg:col-span-7">
            <Card
              eyebrow={t.live.prayerForm.eyebrow}
              title={t.live.prayerForm.title}
              subtitle={t.live.prayerForm.subtitle}
            >
              <form onSubmit={submitLivePrayer} className="space-y-5 text-sm">
                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="live-intention-type" className="mb-2 block text-xs font-semibold text-ink-secondary">
                      {t.live.prayerForm.typeLabel}
                    </label>
                    <select
                      id="live-intention-type"
                      value={intentionType}
                      onChange={(e) => setIntentionType(e.target.value)}
                      className="w-full rounded-xl border px-4 py-3"
                    >
                      <option value="THANKSGIVING">{t.live.prayerForm.types.THANKSGIVING}</option>
                      <option value="SOUL">{t.live.prayerForm.types.SOUL}</option>
                      <option value="PETITION">{t.live.prayerForm.types.PETITION}</option>
                      <option value="HEALING">{t.live.prayerForm.types.HEALING}</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="live-requester-name" className="mb-2 block text-xs font-semibold text-ink-secondary">
                      {t.live.prayerForm.yourNameLabel}
                    </label>
                    <input
                      id="live-requester-name"
                      type="text"
                      required
                      placeholder={t.live.prayerForm.yourNamePlaceholder}
                      value={requestedByName}
                      onChange={(e) => setRequestedByName(e.target.value)}
                      className="w-full rounded-xl border px-4 py-3"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="live-offered-for" className="mb-2 block text-xs font-semibold text-ink-secondary">
                    {t.live.prayerForm.offeredForLabel}
                  </label>
                  <textarea
                    id="live-offered-for"
                    required
                    rows={3}
                    placeholder={t.live.prayerForm.offeredForPlaceholder}
                    value={offeredFor}
                    onChange={(e) => setOfferedFor(e.target.value)}
                    className="w-full rounded-xl border px-4 py-3"
                  />
                </div>

                {intentionStatus && (
                  <p className="rounded-2xl border border-olive/25 bg-olive-wash px-4 py-3 text-xs font-medium text-olive">
                    {intentionStatus}
                  </p>
                )}

                <Magnetic intensity={0.14} range={80}>
                  <button
                    type="submit"
                    disabled={submittingPrayer}
                    className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-umber px-7 py-3 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60 sm:text-sm"
                  >
                    {submittingPrayer && <Spinner className="h-4 w-4" />}
                    <span>
                      {submittingPrayer
                        ? t.live.prayerForm.submitting
                        : t.live.prayerForm.submit}
                    </span>
                    {!submittingPrayer && <ArrowUpRight className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </Magnetic>
              </form>
            </Card>
          </InView>

          <InView className="lg:col-span-5">
            <Card
              eyebrow={t.live.archive.eyebrow}
              title={t.live.archive.title}
              subtitle={t.live.archive.subtitle}
            >
              {loadingStream ? (
                <SectionLoader label={t.live.archive.loading} rows={3} />
              ) : archived.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-chiseled bg-limestone p-10 text-center">
                  <Video className="mx-auto h-6 w-6 text-ash-stone" aria-hidden="true" />
                  <p className="mt-3 text-sm text-muted-stone">{t.live.archive.empty}</p>
                </div>
              ) : (
                <ul className="divide-y divide-parchment text-sm">
                  {archived.map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-4 py-4">
                      <div className="min-w-0">
                        <div className="font-serif text-base font-medium text-ink">{a.title}</div>
                        <div className="mt-0.5 text-xs text-muted-stone">
                          {localizeBroadcastPlatform(a.platform)} (
                          {formatLocalizedDate(a.scheduledStartAt, locale, "short")})
                        </div>
                      </div>
                      <a
                        href={a.embedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-chiseled bg-limestone px-4 py-2 text-xs font-semibold text-umber transition-colors hover:border-brass hover:bg-paper"
                      >
                        <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                        <span>{t.live.archive.watchCta}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </InView>
        </div>
      </div>
    </div>
  );
}
