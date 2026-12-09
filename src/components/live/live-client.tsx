"use client";

import { ArrowUpRight, CalendarClock, ChevronDown, Play, Radio, Video } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { GiveForms } from "@/components/giving/give-forms";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import {
  Disclosure,
  DisclosureContent,
  InView,
  Magnetic,
} from "@/components/motion-primitives";
import { Card, StatusBadge } from "@/components/ui/card";
import {
  FormAlert,
  FormField,
  Input,
  Select,
  Textarea,
  getFieldDescribedBy,
} from "@/components/ui/form";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { localizePath } from "@/i18n/config";
import { localizeBroadcastPlatform } from "@/i18n/content-overlays";
import { useLocale } from "@/i18n/context";
import { formatLocalizedDate, formatStatusLabel, interpolate } from "@/i18n/format";
import { getCached, setCached } from "@/lib/client-cache";
import {
  type FieldErrors,
  focusFirstInvalidField,
  isValidPersonName,
  parseApiFormError,
} from "@/lib/form-validation";
import { todayPhtDateString } from "@/lib/time-slots";

export interface LiveStreamSession {
  id: string;
  title: string;
  platform: string;
  embedUrl: string;
  scheduledStartAt: string;
  status: string;
  celebrantName: string | null;
}

export interface LivestreamCacheData {
  liveNow: LiveStreamSession | null;
  scheduled: LiveStreamSession[];
  archived: LiveStreamSession[];
}

type LivePrayerField = "requestedByName" | "offeredFor";

const LIVESTREAM_CACHE_KEY = "public:livestream";

export function LiveClient({ initialData }: { initialData?: LivestreamCacheData }) {
  const { locale, t } = useLocale();
  const toast = useToast();
  const formRef = useRef<HTMLFormElement | null>(null);
  const initialCached = initialData ?? getCached<LivestreamCacheData>(LIVESTREAM_CACHE_KEY);

  const [liveNow, setLiveNow] = useState<LiveStreamSession | null>(
    () => initialCached?.liveNow ?? null
  );
  const [scheduled, setScheduled] = useState<LiveStreamSession[]>(
    () => initialCached?.scheduled ?? []
  );
  const [archived, setArchived] = useState<LiveStreamSession[]>(
    () => initialCached?.archived ?? []
  );
  const [loadingStream, setLoadingStream] = useState(initialCached === undefined);
  const [refreshingStream, setRefreshingStream] = useState(false);
  const [showDonate, setShowDonate] = useState(false);

  const [offeredFor, setOfferedFor] = useState("");
  const [requestedByName, setRequestedByName] = useState("");
  const [intentionType, setIntentionType] = useState("THANKSGIVING");
  const [prayerSuccess, setPrayerSuccess] = useState<string | null>(null);
  const [prayerError, setPrayerError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<LivePrayerField>>({});
  const [submittingPrayer, setSubmittingPrayer] = useState(false);

  useEffect(() => {
    if (initialData !== undefined) {
      setCached<LivestreamCacheData>(LIVESTREAM_CACHE_KEY, initialData);
      setLoadingStream(false);
      return;
    }
    const hasCached = getCached<LivestreamCacheData>(LIVESTREAM_CACHE_KEY) !== undefined;
    if (hasCached) {
      setRefreshingStream(true);
    } else {
      setLoadingStream(true);
    }
    fetch("/api/public/livestream")
      .then((r) => r.json())
      .then(
        (d: {
          liveNow?: LiveStreamSession | null;
          scheduled?: LiveStreamSession[];
          archived?: LiveStreamSession[];
        }) => {
          const nextLive = d.liveNow ?? null;
          const nextScheduled = d.scheduled ?? [];
          const nextArchived = d.archived ?? [];
          setLiveNow(nextLive);
          setScheduled(nextScheduled);
          setArchived(nextArchived);
          setCached<LivestreamCacheData>(LIVESTREAM_CACHE_KEY, {
            liveNow: nextLive,
            scheduled: nextScheduled,
            archived: nextArchived,
          });
        }
      )
      .catch(() => {})
      .finally(() => {
        setLoadingStream(false);
        setRefreshingStream(false);
      });
  }, [initialData]);

  function setFieldError(field: LivePrayerField, msg: string | null) {
    setFieldErrors((prev) => {
      if (!msg && !prev[field]) return prev;
      if (msg && prev[field] === msg) return prev;
      const next = { ...prev };
      if (msg) {
        next[field] = msg;
      } else {
        delete next[field];
      }
      return next;
    });
  }

  function clearFieldError(field: LivePrayerField) {
    setFieldError(field, null);
  }

  function validateField(field: LivePrayerField): string | null {
    if (field === "requestedByName") {
      const trimmed = requestedByName.trim();
      if (!trimmed) return t.common.forms.validation.required;
      if (trimmed.length < 2) {
        return interpolate(t.common.forms.validation.minChars, { min: 2 });
      }
      if (trimmed.length > 160) {
        return interpolate(t.common.forms.validation.maxChars, { max: 160 });
      }
      if (!isValidPersonName(trimmed)) {
        return t.common.forms.validation.invalidName;
      }
      return null;
    }

    const trimmedOffered = offeredFor.trim();
    if (!trimmedOffered) return t.common.forms.validation.required;
    if (trimmedOffered.length < 2) {
      return interpolate(t.common.forms.validation.minChars, { min: 2 });
    }
    if (trimmedOffered.length > 500) {
      return interpolate(t.common.forms.validation.maxChars, { max: 500 });
    }
    return null;
  }

  async function submitLivePrayer(e: React.FormEvent) {
    e.preventDefault();
    setPrayerSuccess(null);
    setPrayerError(null);

    const nextErrors: FieldErrors<LivePrayerField> = {};
    const nameErr = validateField("requestedByName");
    if (nameErr) nextErrors.requestedByName = nameErr;
    const offeredErr = validateField("offeredFor");
    if (offeredErr) nextErrors.offeredFor = offeredErr;

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setPrayerError(t.common.forms.reviewErrors);
      focusFirstInvalidField(formRef.current);
      return;
    }

    setFieldErrors({});
    setSubmittingPrayer(true);
    try {
      const todayPht = todayPhtDateString();
      const res = await fetch("/api/public/mass-intentions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetMassDate: todayPht,
          targetMassTime: "09:00",
          intentionType,
          offeredFor: offeredFor.trim(),
          requestedByName: requestedByName.trim(),
          stipendCentavos: 0,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        trackingCode?: string;
        error?: string;
        details?: Record<string, string[]>;
      };
      if (res.ok) {
        const msg = interpolate(t.live.prayerForm.submittedStatus, {
          code: data.trackingCode ?? "",
        });
        setPrayerSuccess(msg);
        setOfferedFor("");
        toast.success(msg);
      } else {
        const parsed = parseApiFormError<LivePrayerField>(data, {
          fallback: t.live.prayerForm.submitFailed,
          validationFallback: t.common.forms.reviewErrors,
          fieldMap: {
            requestedByName: "requestedByName",
            offeredFor: "offeredFor",
          },
          fieldMessages: {
            requestedByName: t.common.forms.validation.invalidName,
            offeredFor: interpolate(t.common.forms.validation.minChars, { min: 2 }),
          },
        });
        setFieldErrors(parsed.fieldErrors);
        setPrayerError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formRef.current);
        }
      }
    } catch {
      const errMsg = t.live.prayerForm.networkError;
      setPrayerError(errMsg);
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
            href={localizePath("/masses", locale)}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-walnut-ink px-6 py-3 text-xs font-semibold text-ink transition-colors hover:bg-brass-wash sm:text-sm"
          >
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.live.hero.viewSchedulesCta}</span>
          </Link>
          <button
            type="button"
            aria-expanded={showDonate}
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
                      href={localizePath("/masses", locale)}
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
              <form ref={formRef} noValidate onSubmit={submitLivePrayer} className="space-y-5 text-sm">
                <div className="grid gap-5 sm:grid-cols-2">
                  <FormField
                    id="live-intention-type"
                    label={t.live.prayerForm.typeLabel}
                    required
                  >
                    <Select
                      id="live-intention-type"
                      value={intentionType}
                      onChange={(e) => setIntentionType(e.target.value)}
                    >
                      <option value="THANKSGIVING">{t.live.prayerForm.types.THANKSGIVING}</option>
                      <option value="SOUL">{t.live.prayerForm.types.SOUL}</option>
                      <option value="PETITION">{t.live.prayerForm.types.PETITION}</option>
                      <option value="HEALING">{t.live.prayerForm.types.HEALING}</option>
                    </Select>
                  </FormField>

                  <FormField
                    id="live-requester-name"
                    label={t.live.prayerForm.yourNameLabel}
                    required
                    error={fieldErrors.requestedByName}
                  >
                    <Input
                      id="live-requester-name"
                      type="text"
                      autoComplete="name"
                      required
                      placeholder={t.live.prayerForm.yourNamePlaceholder}
                      value={requestedByName}
                      onChange={(e) => {
                        setRequestedByName(e.target.value);
                        clearFieldError("requestedByName");
                      }}
                      onBlur={() =>
                        setFieldError("requestedByName", validateField("requestedByName"))
                      }
                      invalid={Boolean(fieldErrors.requestedByName)}
                      aria-describedby={getFieldDescribedBy(
                        "live-requester-name",
                        fieldErrors.requestedByName
                      )}
                    />
                  </FormField>
                </div>

                <FormField
                  id="live-offered-for"
                  label={t.live.prayerForm.offeredForLabel}
                  required
                  charCount={{ current: offeredFor.length, max: 500 }}
                  error={fieldErrors.offeredFor}
                >
                  <Textarea
                    id="live-offered-for"
                    required
                    rows={3}
                    maxLength={500}
                    placeholder={t.live.prayerForm.offeredForPlaceholder}
                    value={offeredFor}
                    onChange={(e) => {
                      setOfferedFor(e.target.value);
                      clearFieldError("offeredFor");
                    }}
                    onBlur={() => setFieldError("offeredFor", validateField("offeredFor"))}
                    invalid={Boolean(fieldErrors.offeredFor)}
                    aria-describedby={getFieldDescribedBy(
                      "live-offered-for",
                      fieldErrors.offeredFor
                    )}
                  />
                </FormField>

                {prayerError && <FormAlert tone="error">{prayerError}</FormAlert>}

                {prayerSuccess && <FormAlert tone="success">{prayerSuccess}</FormAlert>}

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

          <InView className="lg:col-span-5 space-y-6">
            {scheduled.length > 0 && (
              <Card
                eyebrow={t.live.hero.eyebrow}
                title={t.live.upcoming.title}
                subtitle={t.live.upcoming.subtitle}
              >
                <ul className="divide-y divide-parchment text-sm">
                  {scheduled.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-4 py-3.5">
                      <div className="min-w-0">
                        <div className="font-serif text-base font-medium text-ink">{s.title}</div>
                        <div className="mt-0.5 text-xs text-muted-stone">
                          {localizeBroadcastPlatform(s.platform)} ·{" "}
                          {formatLocalizedDate(s.scheduledStartAt, locale, "short")}
                          {s.celebrantName ? ` · ${s.celebrantName}` : ""}
                        </div>
                      </div>
                      <StatusBadge status="SCHEDULED" label={formatStatusLabel("SCHEDULED", locale)} />
                    </li>
                  ))}
                </ul>
              </Card>
            )}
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
