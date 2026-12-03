"use client";

import { ArrowUpRight, Building2, CalendarDays } from "lucide-react";
import { useEffect, useState } from "react";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import { AnimatedGroup, InView, Magnetic } from "@/components/motion-primitives";
import { Card } from "@/components/ui/card";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { localizeFacilityName } from "@/i18n/content-overlays";
import { useLocale } from "@/i18n/context";
import { formatLocalizedDateTime, formatLocalizedTime12h, interpolate } from "@/i18n/format";
import { getCached, setCached } from "@/lib/client-cache";

interface FacilityOption {
  id: string;
  name: string;
  capacity: number | null;
}

interface EventRow {
  id: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
}

interface FacilitiesCacheData {
  facilities: FacilityOption[];
  events: EventRow[];
}

const FACILITIES_CACHE_KEY = "public:facilities";

export default function PublicFacilitiesPage() {
  const { locale, t } = useLocale();
  const toast = useToast();
  const initialCached = getCached<FacilitiesCacheData>(FACILITIES_CACHE_KEY);

  const [facilities, setFacilities] = useState<FacilityOption[]>(
    () => initialCached?.facilities ?? []
  );
  const [events, setEvents] = useState<EventRow[]>(() => initialCached?.events ?? []);
  const [loadingData, setLoadingData] = useState(initialCached === undefined);
  const [refreshingData, setRefreshingData] = useState(false);
  const [facilityId, setFacilityId] = useState(() => initialCached?.facilities[0]?.id ?? "");
  const [requesterName, setRequesterName] = useState("");
  const [requesterEmail, setRequesterEmail] = useState("");
  const [requesterPhone, setRequesterPhone] = useState("");
  const [purpose, setPurpose] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState("14:00");
  const [endTime, setEndTime] = useState("16:00");
  const [trackingCode, setTrackingCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const hasCached = getCached<FacilitiesCacheData>(FACILITIES_CACHE_KEY) !== undefined;
    if (hasCached) {
      setRefreshingData(true);
    } else {
      setLoadingData(true);
    }
    fetch("/api/public/facilities")
      .then((r) => r.json())
      .then((d: { facilities?: FacilityOption[]; events?: EventRow[] }) => {
        const fl = d.facilities ?? [];
        const ev = d.events ?? [];
        setFacilities(fl);
        setEvents(ev);
        setCached<FacilitiesCacheData>(FACILITIES_CACHE_KEY, { facilities: fl, events: ev });
        if (fl[0]) setFacilityId((prev) => prev || fl[0].id);
      })
      .catch(() => {})
      .finally(() => {
        setLoadingData(false);
        setRefreshingData(false);
      });
  }, []);

  async function submitReservation(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setTrackingCode(null);
    setSubmitting(true);
    try {
      const startIso = new Date(`${date}T${startTime}:00+08:00`).toISOString();
      const endIso = new Date(`${date}T${endTime}:00+08:00`).toISOString();

      const res = await fetch("/api/public/facilities/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          facilityId,
          requesterName,
          requesterEmail: requesterEmail || null,
          requesterPhone,
          purpose,
          startIso,
          endIso,
        }),
      });
      const data = (await res.json()) as { trackingCode?: string; error?: string };
      if (!res.ok) {
        const errMsg = data.error ?? t.facilities.formCard.errors.failed;
        setError(errMsg);
        toast.error(errMsg);
        return;
      }
      setTrackingCode(data.trackingCode ?? null);
      setPurpose("");
      if (data.trackingCode) {
        toast.success(
          interpolate(t.facilities.formCard.toasts.submitted, { code: data.trackingCode })
        );
      }
    } catch {
      const errMsg = t.facilities.formCard.errors.network;
      setError(errMsg);
      toast.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <PublicPageHero
        eyebrow={t.facilities.hero.eyebrow}
        title={t.facilities.hero.title}
        description={t.facilities.hero.description}
        image="/images/parish-courtyard.jpg"
        imageAlt={t.facilities.hero.imageAlt}
      />

      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
          <div className="space-y-6 lg:col-span-5">
            <InView>
              <Card
                eyebrow={t.facilities.eventsCard.eyebrow}
                title={t.facilities.eventsCard.title}
                subtitle={t.facilities.eventsCard.subtitle}
                action={
                  refreshingData && !loadingData ? (
                    <InlineRefreshBadge label={t.facilities.eventsCard.refreshing} />
                  ) : undefined
                }
              >
                {loadingData ? (
                  <SectionLoader label={t.facilities.eventsCard.loading} rows={3} />
                ) : events.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-chiseled bg-limestone p-8 text-center">
                    <CalendarDays className="mx-auto h-6 w-6 text-ash-stone" aria-hidden="true" />
                    <p className="mt-3 text-sm text-muted-stone">
                      {t.facilities.eventsCard.empty}
                    </p>
                  </div>
                ) : (
                  <AnimatedGroup as="ul" asChild="li" className="divide-y divide-parchment text-sm">
                    {events.map((ev) => (
                      <div key={ev.id} className="py-4 first:pt-0 last:pb-0">
                        <div className="font-serif text-lg font-medium text-ink">{ev.title}</div>
                        <div className="tabular-nums mt-1 text-xs font-medium text-brass">
                          {formatLocalizedDateTime(ev.startsAt, locale)}{" "}
                          {t.facilities.eventsCard.timeToConnector}{" "}
                          {formatLocalizedTime12h(ev.endsAt)}
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-muted-stone">
                          {ev.description}
                        </p>
                      </div>
                    ))}
                  </AnimatedGroup>
                )}
              </Card>
            </InView>

            {facilities.length > 0 && (
              <InView>
                <div className="rounded-3xl border border-chiseled bg-travertine p-6 sm:p-7">
                  <div className="flex items-center gap-2 text-xs font-semibold text-umber">
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                    <span>{t.facilities.spacesCard.title}</span>
                  </div>
                  <ul className="mt-4 divide-y divide-chiseled text-sm">
                    {facilities.map((f) => (
                      <li key={f.id} className="flex items-center justify-between gap-3 py-3">
                        <span className="font-medium text-ink">
                          {localizeFacilityName(f.name, locale)}
                        </span>
                        <span className="tabular-nums text-xs text-muted-stone">
                          {f.capacity
                            ? interpolate(t.facilities.spacesCard.capacityLimit, {
                                capacity: f.capacity,
                              })
                            : t.facilities.spacesCard.openCapacity}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </InView>
            )}
          </div>

          <InView className="lg:col-span-7">
            <Card
              eyebrow={t.facilities.formCard.eyebrow}
              title={t.facilities.formCard.title}
              subtitle={t.facilities.formCard.subtitle}
            >
              <form onSubmit={submitReservation} className="space-y-6 text-sm">
                <div>
                  <label htmlFor="fac-venue" className="mb-2 block text-xs font-semibold text-ink-secondary">
                    {t.facilities.formCard.venueLabel}
                  </label>
                  <select
                    id="fac-venue"
                    value={facilityId}
                    onChange={(e) => setFacilityId(e.target.value)}
                    required
                    disabled={loadingData && facilities.length === 0}
                    className="w-full rounded-xl border px-4 py-3"
                  >
                    {loadingData && facilities.length === 0 ? (
                      <option value="">{t.facilities.formCard.loadingVenues}</option>
                    ) : (
                      facilities.map((f) => (
                        <option key={f.id} value={f.id}>
                          {localizeFacilityName(f.name, locale)}{" "}
                          {f.capacity
                            ? interpolate(t.facilities.formCard.capacityOption, {
                                capacity: f.capacity,
                              })
                            : ""}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="grid gap-5 sm:grid-cols-3">
                  <div>
                    <label htmlFor="fac-date" className="mb-2 block text-xs font-semibold text-ink-secondary">
                      {t.facilities.formCard.dateLabel}
                    </label>
                    <input
                      id="fac-date"
                      type="date"
                      required
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full rounded-xl border px-4 py-3"
                    />
                  </div>
                  <div>
                    <label htmlFor="fac-start" className="mb-2 block text-xs font-semibold text-ink-secondary">
                      {t.facilities.formCard.startTimeLabel}
                    </label>
                    <input
                      id="fac-start"
                      type="time"
                      required
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full rounded-xl border px-4 py-3"
                    />
                  </div>
                  <div>
                    <label htmlFor="fac-end" className="mb-2 block text-xs font-semibold text-ink-secondary">
                      {t.facilities.formCard.endTimeLabel}
                    </label>
                    <input
                      id="fac-end"
                      type="time"
                      required
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="w-full rounded-xl border px-4 py-3"
                    />
                  </div>
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="fac-name" className="mb-2 block text-xs font-semibold text-ink-secondary">
                      {t.facilities.formCard.nameLabel}
                    </label>
                    <input
                      id="fac-name"
                      type="text"
                      required
                      placeholder={t.facilities.formCard.namePlaceholder}
                      value={requesterName}
                      onChange={(e) => setRequesterName(e.target.value)}
                      className="w-full rounded-xl border px-4 py-3"
                    />
                  </div>
                  <div>
                    <label htmlFor="fac-phone" className="mb-2 block text-xs font-semibold text-ink-secondary">
                      {t.facilities.formCard.phoneLabel}
                    </label>
                    <input
                      id="fac-phone"
                      type="text"
                      required
                      placeholder={t.facilities.formCard.phonePlaceholder}
                      value={requesterPhone}
                      onChange={(e) => setRequesterPhone(e.target.value)}
                      className="w-full rounded-xl border px-4 py-3"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="fac-email" className="mb-2 block text-xs font-semibold text-ink-secondary">
                    {t.facilities.formCard.emailLabel}
                  </label>
                  <input
                    id="fac-email"
                    type="email"
                    placeholder={t.facilities.formCard.emailPlaceholder}
                    value={requesterEmail}
                    onChange={(e) => setRequesterEmail(e.target.value)}
                    className="w-full rounded-xl border px-4 py-3"
                  />
                </div>

                <div>
                  <label htmlFor="fac-purpose" className="mb-2 block text-xs font-semibold text-ink-secondary">
                    {t.facilities.formCard.purposeLabel}
                  </label>
                  <textarea
                    id="fac-purpose"
                    required
                    rows={3}
                    placeholder={t.facilities.formCard.purposePlaceholder}
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                    className="w-full rounded-xl border px-4 py-3"
                  />
                </div>

                {error && (
                  <p role="alert" className="rounded-2xl border border-crimson/25 bg-crimson-wash px-4 py-3 text-xs text-crimson-deep">
                    {error}
                  </p>
                )}

                {trackingCode && (
                  <p className="rounded-2xl border border-olive/25 bg-olive-wash p-4 text-xs font-semibold text-olive">
                    {t.facilities.formCard.submittedPrefix}{" "}
                    <span className="font-mono">{trackingCode}</span>
                  </p>
                )}

                <div className="flex justify-end border-t border-parchment pt-5">
                  <Magnetic intensity={0.14} range={84}>
                    <button
                      type="submit"
                      disabled={submitting || !facilityId}
                      className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-umber px-7 py-3.5 text-sm font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
                    >
                      {submitting && <Spinner className="h-4 w-4" />}
                      <span>
                        {submitting
                          ? t.facilities.formCard.submitting
                          : t.facilities.formCard.submit}
                      </span>
                      {!submitting && <ArrowUpRight className="h-4 w-4" aria-hidden="true" />}
                    </button>
                  </Magnetic>
                </div>
              </form>
            </Card>
          </InView>
        </div>
      </div>
    </div>
  );
}
