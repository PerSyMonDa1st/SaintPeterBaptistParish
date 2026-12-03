"use client";

import { ArrowUpRight, CalendarDays, Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import {
  AnimatedBackground,
  Disclosure,
  DisclosureContent,
  DisclosureTrigger,
  InView,
  Magnetic,
} from "@/components/motion-primitives";
import { Card } from "@/components/ui/card";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { getCached, setCached } from "@/lib/client-cache";
import { DIRECT_GIVING_CHANNELS } from "@/lib/giving-channels";
import { cn } from "@/lib/utils";

interface ScheduleRow {
  id: string;
  title: string;
  dayOfWeek: number | null;
  specialDate: string | null;
  startTimePht: string;
  language: string;
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const INTENTION_CATEGORIES = [
  { value: "THANKSGIVING", label: "Thanksgiving" },
  { value: "SOUL", label: "Eternal Repose (Soul)" },
  { value: "PETITION", label: "Special Petition" },
  { value: "HEALING", label: "Healing" },
  { value: "BIRTHDAY", label: "Birthday" },
  { value: "ANNIVERSARY", label: "Anniversary" },
] as const;

const MASS_SCHEDULES_CACHE_KEY = "public:mass-schedules";

export default function PublicMassesPage() {
  const toast = useToast();
  const initialSchedules = getCached<ScheduleRow[]>(MASS_SCHEDULES_CACHE_KEY);
  const initialSelected = initialSchedules
    ? (initialSchedules.find((s) => s.startTimePht.slice(0, 5) === "09:00") ?? initialSchedules[0])
    : undefined;

  const [schedules, setSchedules] = useState<ScheduleRow[]>(() => initialSchedules ?? []);
  const [loadingSchedules, setLoadingSchedules] = useState(initialSchedules === undefined);
  const [refreshingSchedules, setRefreshingSchedules] = useState(false);
  const [dayFilter, setDayFilter] = useState<"all" | "sunday" | "weekday">("all");
  const [selectedScheduleId, setSelectedScheduleId] = useState<string | null>(
    () => initialSelected?.id ?? null
  );
  const [targetMassDate, setTargetMassDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [targetMassTime, setTargetMassTime] = useState(
    () => initialSelected?.startTimePht.slice(0, 5) ?? "09:00"
  );
  const [intentionType, setIntentionType] = useState("THANKSGIVING");
  const [offeredFor, setOfferedFor] = useState("");
  const [requestedByName, setRequestedByName] = useState("");
  const [requestedByEmail, setRequestedByEmail] = useState("");
  const [stipendPesos, setStipendPesos] = useState("0");
  const [result, setResult] = useState<{ trackingCode: string; hadStipend: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const hasCached = getCached<ScheduleRow[]>(MASS_SCHEDULES_CACHE_KEY) !== undefined;
    if (hasCached) {
      setRefreshingSchedules(true);
    } else {
      setLoadingSchedules(true);
    }
    fetch("/api/public/masses/schedules")
      .then((r) => r.json())
      .then((d: { schedules?: ScheduleRow[] }) => {
        const loaded = d.schedules ?? [];
        setSchedules(loaded);
        setCached<ScheduleRow[]>(MASS_SCHEDULES_CACHE_KEY, loaded);
        const initial =
          loaded.find((s) => s.startTimePht.slice(0, 5) === "09:00") ?? loaded[0];
        if (initial) {
          setSelectedScheduleId((prev) => prev ?? initial.id);
          setTargetMassTime((prev) => prev || initial.startTimePht.slice(0, 5));
        }
      })
      .catch(() => {})
      .finally(() => {
        setLoadingSchedules(false);
        setRefreshingSchedules(false);
      });
  }, []);

  const visibleSchedules = useMemo(() => {
    if (dayFilter === "sunday") return schedules.filter((s) => s.dayOfWeek === 0);
    if (dayFilter === "weekday") return schedules.filter((s) => s.dayOfWeek !== 0);
    return schedules;
  }, [schedules, dayFilter]);

  async function submitIntention(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setSubmitting(true);
    try {
      const stipendCentavos = Math.max(0, Math.round(Number(stipendPesos || 0) * 100));
      const res = await fetch("/api/public/mass-intentions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          massScheduleId: selectedScheduleId,
          targetMassDate,
          targetMassTime,
          intentionType,
          offeredFor,
          requestedByName,
          requestedByEmail: requestedByEmail || null,
          stipendCentavos,
        }),
      });
      const data = (await res.json()) as {
        trackingCode?: string;
        error?: string;
      };
      if (!res.ok) {
        const errMsg = data.error ?? "Failed to submit Mass intention";
        setError(errMsg);
        toast.error(errMsg);
        return;
      }
      setResult({ trackingCode: data.trackingCode!, hadStipend: stipendCentavos > 0 });
      setOfferedFor("");
      toast.success(`Mass intention submitted. Tracking code: ${data.trackingCode}`);
    } catch {
      const errMsg = "Network error while submitting Mass intention.";
      setError(errMsg);
      toast.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <PublicPageHero
        eyebrow="Mass Times & Intentions"
        title="Mass Schedules & Intentions"
        description="Check weekly Mass times in Philippine Time (PHT) and offer thanksgiving, soul, healing, or special Mass intentions online."
        image="/images/liturgy-altar.jpg"
        imageAlt="Altar candles prepared for Mass at San Pedro Bautista Parish"
      />

      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
          <InView className="lg:sticky lg:top-24 lg:col-span-5">
            <Card
              eyebrow="Select a Mass"
              title="Mass Schedules (PHT)"
              subtitle="Click any Mass time below to prefill your intention schedule."
            >
              <div className="mb-5 inline-flex flex-wrap gap-1 rounded-full border border-chiseled bg-travertine p-1">
                <AnimatedBackground
                  value={dayFilter}
                  onValueChange={(val) => {
                    if (val === "all" || val === "sunday" || val === "weekday") {
                      setDayFilter(val);
                    }
                  }}
                  className="rounded-full bg-umber"
                  transition={{ type: "spring", bounce: 0.1, duration: 0.16 }}
                >
                  {(
                    [
                      ["all", "All"],
                      ["sunday", "Sunday"],
                      ["weekday", "Weekdays"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      data-id={id}
                      className={cn(
                        "whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors",
                        dayFilter === id ? "text-walnut-ink" : "text-muted-stone hover:text-ink"
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </AnimatedBackground>
              </div>

              {refreshingSchedules && !loadingSchedules && (
                <div className="mb-3 flex justify-end">
                  <InlineRefreshBadge label="Refreshing schedules..." />
                </div>
              )}

              {loadingSchedules ? (
                <SectionLoader label="Loading Mass schedules..." rows={4} />
              ) : visibleSchedules.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-chiseled bg-limestone p-8 text-center text-sm text-muted-stone">
                  Mass schedules will appear here once published by the Parish Office.
                </div>
              ) : (
                <ul className="divide-y divide-parchment text-sm">
                  {visibleSchedules.map((s) => {
                    const timeHhMm = s.startTimePht.slice(0, 5);
                    const isSelected = selectedScheduleId === s.id;
                    return (
                      <li key={s.id}>
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => {
                            setSelectedScheduleId(s.id);
                            setTargetMassTime(timeHhMm);
                          }}
                          className={cn(
                            "flex w-full items-center justify-between gap-3 rounded-xl px-3 py-3.5 text-left transition-colors",
                            isSelected ? "bg-brass-wash" : "hover:bg-limestone"
                          )}
                        >
                          <div>
                            <div className="font-serif text-base font-medium text-ink">
                              {s.dayOfWeek !== null ? DAYS[s.dayOfWeek] : s.specialDate}
                            </div>
                            <div className="mt-0.5 text-xs text-muted-stone">
                              {s.title} ({s.language})
                            </div>
                          </div>
                          <span
                            className={cn(
                              "tabular-nums inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold",
                              isSelected
                                ? "border-umber bg-umber text-walnut-ink"
                                : "border-parchment bg-limestone text-umber"
                            )}
                          >
                            {isSelected && <Check className="h-3 w-3" aria-hidden="true" />}
                            <span>{timeHhMm}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </InView>

          <InView className="lg:col-span-7">
            <Card
              eyebrow="Intention Registry"
              title="Offer a Mass Intention"
              subtitle="Requests enter as Pending Approval until confirmed by parish staff."
            >
              <form onSubmit={submitIntention} className="space-y-6 text-sm">
                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="mass-date" className="mb-2 block text-xs font-semibold text-ink-secondary">
                      Mass Date
                    </label>
                    <input
                      id="mass-date"
                      type="date"
                      required
                      value={targetMassDate}
                      onChange={(e) => setTargetMassDate(e.target.value)}
                      className="w-full rounded-xl border px-4 py-3"
                    />
                  </div>
                  <div>
                    <label htmlFor="mass-time" className="mb-2 block text-xs font-semibold text-ink-secondary">
                      Mass Time (PHT)
                    </label>
                    <input
                      id="mass-time"
                      type="time"
                      required
                      value={targetMassTime}
                      onChange={(e) => {
                        setTargetMassTime(e.target.value);
                        setSelectedScheduleId(null);
                      }}
                      className="w-full rounded-xl border px-4 py-3"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-2.5 block text-xs font-semibold text-ink-secondary">
                    Intention Category
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <AnimatedBackground
                      value={intentionType}
                      onValueChange={(val) => {
                        if (val) setIntentionType(val);
                      }}
                      className="rounded-full bg-umber"
                      transition={{ type: "spring", bounce: 0.1, duration: 0.16 }}
                    >
                      {INTENTION_CATEGORIES.map((cat) => (
                        <button
                          key={cat.value}
                          type="button"
                          data-id={cat.value}
                          className={cn(
                            "whitespace-nowrap rounded-full border px-4 py-2 text-xs font-semibold transition-colors",
                            intentionType === cat.value
                              ? "border-transparent text-walnut-ink"
                              : "border-chiseled bg-limestone text-muted-stone hover:border-brass hover:text-ink"
                          )}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </AnimatedBackground>
                  </div>
                </div>

                <div>
                  <label htmlFor="mass-offered-for" className="mb-2 block text-xs font-semibold text-ink-secondary">
                    Offered For
                  </label>
                  <textarea
                    id="mass-offered-for"
                    required
                    rows={3}
                    placeholder="Names and intention details"
                    value={offeredFor}
                    onChange={(e) => setOfferedFor(e.target.value)}
                    className="w-full rounded-xl border px-4 py-3"
                  />
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="mass-requested-by" className="mb-2 block text-xs font-semibold text-ink-secondary">
                      Requested By
                    </label>
                    <input
                      id="mass-requested-by"
                      type="text"
                      required
                      placeholder="Your full name"
                      value={requestedByName}
                      onChange={(e) => setRequestedByName(e.target.value)}
                      className="w-full rounded-xl border px-4 py-3"
                    />
                  </div>
                  <div>
                    <label htmlFor="mass-email" className="mb-2 block text-xs font-semibold text-ink-secondary">
                      Email (optional)
                    </label>
                    <input
                      id="mass-email"
                      type="email"
                      placeholder="For confirmation updates"
                      value={requestedByEmail}
                      onChange={(e) => setRequestedByEmail(e.target.value)}
                      className="w-full rounded-xl border px-4 py-3"
                    />
                  </div>
                </div>

                <div className="rounded-2xl border border-parchment bg-limestone p-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <label htmlFor="mass-stipend" className="block text-xs font-semibold text-ink-secondary">
                        Optional Mass Stipend (PHP)
                      </label>
                      <p className="mt-0.5 text-xs text-muted-stone">
                        Leave at 0 to offer an intention without a stipend.
                      </p>
                    </div>
                    <input
                      id="mass-stipend"
                      type="number"
                      min="0"
                      step="1"
                      placeholder="0"
                      value={stipendPesos}
                      onChange={(e) => setStipendPesos(e.target.value)}
                      className="tabular-nums w-36 rounded-xl border px-4 py-2.5 text-right font-medium"
                    />
                  </div>

                  <Disclosure open={Number(stipendPesos) > 0}>
                    <DisclosureTrigger className="sr-only">Stipend Transfer Instructions</DisclosureTrigger>
                    <DisclosureContent>
                      <div className="mt-4 space-y-2 border-t border-parchment pt-4 text-xs leading-relaxed text-muted-stone">
                        <p>
                          Send optional stipends via{" "}
                          <span className="font-semibold text-ink">
                            GCash ({DIRECT_GIVING_CHANNELS.gcash.formattedNumber})
                          </span>{" "}
                          or our <span className="font-semibold text-ink">MariBank InstaPay / QR Ph</span> code on the{" "}
                          <Link href="/give" className="font-semibold text-umber underline decoration-brass underline-offset-4">
                            Online Donations
                          </Link>{" "}
                          page (choose <span className="font-medium text-ink">Mass Stipends &amp; Offerings</span>), or settle at the parish office.
                        </p>
                      </div>
                    </DisclosureContent>
                  </Disclosure>
                </div>

                {error && (
                  <p role="alert" className="rounded-2xl border border-crimson/25 bg-crimson-wash px-4 py-3 text-xs text-crimson-deep">
                    {error}
                  </p>
                )}

                {result && (
                  <div className="space-y-3 rounded-2xl border border-olive/25 bg-olive-wash p-5 text-xs text-olive">
                    <p className="font-semibold">
                      Submitted. Tracking Code: <span className="font-mono">{result.trackingCode}</span>
                    </p>
                    {result.hadStipend && (
                      <Link
                        href="/give"
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-umber px-4 py-2 font-semibold text-walnut-ink"
                      >
                        <span>Send Stipend via GCash / QR Ph</span>
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-parchment pt-5">
                  <span className="inline-flex items-center gap-2 text-xs text-muted-stone">
                    <CalendarDays className="h-4 w-4 text-brass" aria-hidden="true" />
                    Celebrant liturgy sheets sync daily
                  </span>
                  <Magnetic intensity={0.14} range={84}>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-umber px-7 py-3.5 text-sm font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
                    >
                      {submitting && <Spinner className="h-4 w-4" />}
                      <span>{submitting ? "Sending Intention..." : "Submit Mass Intention"}</span>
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
