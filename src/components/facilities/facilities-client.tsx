"use client";

import { ArrowUpRight, Building2, CalendarDays } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import { AnimatedGroup, InView, Magnetic } from "@/components/motion-primitives";
import { Card } from "@/components/ui/card";
import {
  FormAlert,
  FormField,
  FormSection,
  Input,
  Select,
  Textarea,
  getFieldDescribedBy,
} from "@/components/ui/form";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { localizePath } from "@/i18n/config";
import { localizeFacilityName } from "@/i18n/content-overlays";
import { useLocale } from "@/i18n/context";
import { formatLocalizedDateTime, formatLocalizedTime12h, interpolate } from "@/i18n/format";
import { getCached, setCached } from "@/lib/client-cache";
import {
  type FieldErrors,
  focusFirstInvalidField,
  isDateNotInPast,
  isValidEmail,
  isValidIsoDate,
  isValidPersonName,
  isValidPhone,
  isValidTimeHhMm,
  parseApiFormError,
  sanitizePhMobileInput,
} from "@/lib/form-validation";
import { phtDateTimeToIso, todayPhtDateString } from "@/lib/time-slots";

export interface FacilityOption {
  id: string;
  name: string;
  capacity: number | null;
}

export interface FacilityEventRow {
  id: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
}

export interface FacilitiesCacheData {
  facilities: FacilityOption[];
  events: FacilityEventRow[];
}

type FacilityField =
  | "facilityId"
  | "date"
  | "startTime"
  | "endTime"
  | "requesterName"
  | "requesterPhone"
  | "requesterEmail"
  | "purpose";

const FACILITIES_CACHE_KEY = "public:facilities";

export function FacilitiesClient({ initialData }: { initialData?: FacilitiesCacheData }) {
  const { locale, t } = useLocale();
  const toast = useToast();
  const formRef = useRef<HTMLFormElement | null>(null);
  const initialCached = initialData ?? getCached<FacilitiesCacheData>(FACILITIES_CACHE_KEY);
  const todayPht = todayPhtDateString();

  const [facilities, setFacilities] = useState<FacilityOption[]>(
    () => initialCached?.facilities ?? []
  );
  const [events, setEvents] = useState<FacilityEventRow[]>(() => initialCached?.events ?? []);
  const [loadingData, setLoadingData] = useState(initialCached === undefined);
  const [refreshingData, setRefreshingData] = useState(false);
  const [facilityId, setFacilityId] = useState(() => initialCached?.facilities[0]?.id ?? "");
  const [requesterName, setRequesterName] = useState("");
  const [requesterEmail, setRequesterEmail] = useState("");
  const [requesterPhone, setRequesterPhone] = useState("");
  const [purpose, setPurpose] = useState("");
  const [date, setDate] = useState(() => todayPhtDateString());
  const [startTime, setStartTime] = useState("14:00");
  const [endTime, setEndTime] = useState("16:00");
  const [trackingCode, setTrackingCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<FacilityField>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (initialData !== undefined) {
      setCached<FacilitiesCacheData>(FACILITIES_CACHE_KEY, initialData);
      setLoadingData(false);
      return;
    }
    const hasCached = getCached<FacilitiesCacheData>(FACILITIES_CACHE_KEY) !== undefined;
    if (hasCached) {
      setRefreshingData(true);
    } else {
      setLoadingData(true);
    }
    fetch("/api/public/facilities")
      .then((r) => r.json())
      .then((d: { facilities?: FacilityOption[]; events?: FacilityEventRow[] }) => {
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
  }, [initialData]);

  function setFieldError(field: FacilityField, msg: string | null) {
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

  function clearFieldError(field: FacilityField) {
    setFieldError(field, null);
  }

  function validateField(field: FacilityField): string | null {
    switch (field) {
      case "facilityId":
        return facilityId ? null : t.common.forms.validation.selectVenue;
      case "date":
        if (!isValidIsoDate(date)) return t.common.forms.validation.invalidDate;
        if (!isDateNotInPast(date, todayPht)) return t.common.forms.validation.dateInPast;
        return null;
      case "startTime":
        return isValidTimeHhMm(startTime) ? null : t.common.forms.validation.invalidTime;
      case "endTime": {
        if (!isValidTimeHhMm(endTime)) return t.common.forms.validation.invalidTime;
        const startIso = phtDateTimeToIso(date, startTime);
        const endIso = phtDateTimeToIso(date, endTime);
        if (startIso && endIso && new Date(endIso) <= new Date(startIso)) {
          return t.common.forms.validation.endAfterStart;
        }
        return null;
      }
      case "requesterName": {
        const trimmed = requesterName.trim();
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
      case "requesterPhone":
        if (!requesterPhone.trim()) return t.common.forms.validation.required;
        if (!isValidPhone(requesterPhone)) return t.common.forms.validation.invalidPhone;
        return null;
      case "requesterEmail": {
        const trimmed = requesterEmail.trim();
        if (trimmed && !isValidEmail(trimmed)) return t.common.forms.validation.invalidEmail;
        return null;
      }
      case "purpose": {
        const trimmed = purpose.trim();
        if (!trimmed) return t.common.forms.validation.required;
        if (trimmed.length < 3) {
          return interpolate(t.common.forms.validation.minChars, { min: 3 });
        }
        if (trimmed.length > 500) {
          return interpolate(t.common.forms.validation.maxChars, { max: 500 });
        }
        return null;
      }
    }
  }

  async function submitReservation(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setTrackingCode(null);

    const fieldsToCheck: FacilityField[] = [
      "facilityId",
      "date",
      "startTime",
      "endTime",
      "requesterName",
      "requesterPhone",
      "requesterEmail",
      "purpose",
    ];
    const nextErrors: FieldErrors<FacilityField> = {};
    for (const f of fieldsToCheck) {
      const msg = validateField(f);
      if (msg) nextErrors[f] = msg;
    }

    const startIso = phtDateTimeToIso(date, startTime);
    const endIso = phtDateTimeToIso(date, endTime);
    if (!nextErrors.date && !nextErrors.startTime && !nextErrors.endTime) {
      if (!startIso || !endIso) {
        nextErrors.date = t.common.forms.validation.invalidDate;
      } else if (new Date(endIso) <= new Date(startIso)) {
        nextErrors.endTime = t.common.forms.validation.endAfterStart;
      }
    }

    if (Object.keys(nextErrors).length > 0 || !startIso || !endIso) {
      setFieldErrors(nextErrors);
      setError(t.common.forms.reviewErrors);
      focusFirstInvalidField(formRef.current);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await fetch("/api/public/facilities/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          facilityId,
          requesterName: requesterName.trim(),
          requesterEmail: requesterEmail.trim() || null,
          requesterPhone: requesterPhone.trim(),
          purpose: purpose.trim(),
          startIso,
          endIso,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        trackingCode?: string;
        error?: string;
        details?: Record<string, string[]>;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<FacilityField>(data, {
          fallback: t.facilities.formCard.errors.failed,
          validationFallback: t.common.forms.reviewErrors,
          fieldMap: {
            facilityId: "facilityId",
            requesterName: "requesterName",
            requesterEmail: "requesterEmail",
            requesterPhone: "requesterPhone",
            purpose: "purpose",
            startIso: "startTime",
            endIso: "endTime",
          },
          fieldMessages: {
            facilityId: t.common.forms.validation.selectVenue,
            requesterName: t.common.forms.validation.invalidName,
            requesterEmail: t.common.forms.validation.invalidEmail,
            requesterPhone: t.common.forms.validation.invalidPhone,
            purpose: interpolate(t.common.forms.validation.minChars, { min: 3 }),
            endTime: t.common.forms.validation.endAfterStart,
          },
        });
        setFieldErrors(parsed.fieldErrors);
        setError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formRef.current);
        }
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
                        <div className="tabular-nums mt-1 text-xs font-medium text-brass-deep">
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
              <form ref={formRef} noValidate onSubmit={submitReservation} className="space-y-6 text-sm">
                <FormField
                  id="fac-venue"
                  label={t.facilities.formCard.venueLabel}
                  required
                  error={fieldErrors.facilityId}
                >
                  <Select
                    id="fac-venue"
                    value={facilityId}
                    onChange={(e) => {
                      setFacilityId(e.target.value);
                      clearFieldError("facilityId");
                    }}
                    loading={loadingData && facilities.length === 0}
                    disabled={loadingData && facilities.length === 0}
                    invalid={Boolean(fieldErrors.facilityId)}
                    aria-describedby={getFieldDescribedBy("fac-venue", fieldErrors.facilityId)}
                    required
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
                  </Select>
                </FormField>

                <FormSection title={t.facilities.formCard.scheduleHeading}>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                      id="fac-date"
                      label={t.facilities.formCard.dateLabel}
                      required
                      error={fieldErrors.date}
                      className="sm:col-span-2"
                    >
                      <Input
                        id="fac-date"
                        type="date"
                        min={todayPht}
                        required
                        value={date}
                        onChange={(e) => {
                          setDate(e.target.value);
                          clearFieldError("date");
                        }}
                        onBlur={() => setFieldError("date", validateField("date"))}
                        invalid={Boolean(fieldErrors.date)}
                        aria-describedby={getFieldDescribedBy("fac-date", fieldErrors.date)}
                      />
                    </FormField>

                    <FormField
                      id="fac-start"
                      label={t.facilities.formCard.startTimeLabel}
                      required
                      error={fieldErrors.startTime}
                    >
                      <Input
                        id="fac-start"
                        type="time"
                        required
                        value={startTime}
                        onChange={(e) => {
                          setStartTime(e.target.value);
                          clearFieldError("startTime");
                          clearFieldError("endTime");
                        }}
                        onBlur={() => setFieldError("startTime", validateField("startTime"))}
                        invalid={Boolean(fieldErrors.startTime)}
                        aria-describedby={getFieldDescribedBy("fac-start", fieldErrors.startTime)}
                      />
                    </FormField>

                    <FormField
                      id="fac-end"
                      label={t.facilities.formCard.endTimeLabel}
                      required
                      error={fieldErrors.endTime}
                    >
                      <Input
                        id="fac-end"
                        type="time"
                        required
                        value={endTime}
                        onChange={(e) => {
                          setEndTime(e.target.value);
                          clearFieldError("endTime");
                        }}
                        onBlur={() => setFieldError("endTime", validateField("endTime"))}
                        invalid={Boolean(fieldErrors.endTime)}
                        aria-describedby={getFieldDescribedBy("fac-end", fieldErrors.endTime)}
                      />
                    </FormField>
                  </div>
                </FormSection>

                <div className="grid gap-5 sm:grid-cols-2">
                  <FormField
                    id="fac-name"
                    label={t.facilities.formCard.nameLabel}
                    required
                    error={fieldErrors.requesterName}
                  >
                    <Input
                      id="fac-name"
                      type="text"
                      autoComplete="name"
                      required
                      placeholder={t.facilities.formCard.namePlaceholder}
                      value={requesterName}
                      onChange={(e) => {
                        setRequesterName(e.target.value);
                        clearFieldError("requesterName");
                      }}
                      onBlur={() => setFieldError("requesterName", validateField("requesterName"))}
                      invalid={Boolean(fieldErrors.requesterName)}
                      aria-describedby={getFieldDescribedBy("fac-name", fieldErrors.requesterName)}
                    />
                  </FormField>

                  <FormField
                    id="fac-phone"
                    label={t.facilities.formCard.phoneLabel}
                    required
                    error={fieldErrors.requesterPhone}
                  >
                    <Input
                      id="fac-phone"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      maxLength={11}
                      required
                      placeholder={t.facilities.formCard.phonePlaceholder}
                      value={requesterPhone}
                      onChange={(e) => {
                        setRequesterPhone(sanitizePhMobileInput(e.target.value));
                        clearFieldError("requesterPhone");
                      }}
                      onBlur={() => setFieldError("requesterPhone", validateField("requesterPhone"))}
                      invalid={Boolean(fieldErrors.requesterPhone)}
                      aria-describedby={getFieldDescribedBy(
                        "fac-phone",
                        fieldErrors.requesterPhone
                      )}
                    />
                  </FormField>
                </div>

                <FormField
                  id="fac-email"
                  label={t.facilities.formCard.emailLabel}
                  error={fieldErrors.requesterEmail}
                >
                  <Input
                    id="fac-email"
                    type="email"
                    autoComplete="email"
                    placeholder={t.facilities.formCard.emailPlaceholder}
                    value={requesterEmail}
                    onChange={(e) => {
                      setRequesterEmail(e.target.value);
                      clearFieldError("requesterEmail");
                    }}
                    onBlur={() => setFieldError("requesterEmail", validateField("requesterEmail"))}
                    invalid={Boolean(fieldErrors.requesterEmail)}
                    aria-describedby={getFieldDescribedBy("fac-email", fieldErrors.requesterEmail)}
                  />
                </FormField>

                <FormField
                  id="fac-purpose"
                  label={t.facilities.formCard.purposeLabel}
                  required
                  charCount={{ current: purpose.length, max: 500 }}
                  error={fieldErrors.purpose}
                >
                  <Textarea
                    id="fac-purpose"
                    required
                    rows={3}
                    maxLength={500}
                    placeholder={t.facilities.formCard.purposePlaceholder}
                    value={purpose}
                    onChange={(e) => {
                      setPurpose(e.target.value);
                      clearFieldError("purpose");
                    }}
                    onBlur={() => setFieldError("purpose", validateField("purpose"))}
                    invalid={Boolean(fieldErrors.purpose)}
                    aria-describedby={getFieldDescribedBy("fac-purpose", fieldErrors.purpose)}
                  />
                </FormField>

                {error && <FormAlert tone="error">{error}</FormAlert>}

                {trackingCode && (
                  <FormAlert tone="success">
                    <p className="font-semibold">
                      {t.facilities.formCard.submittedPrefix}{" "}
                      <span className="font-mono">{trackingCode}</span>
                    </p>
                    <Link
                      href={localizePath(`/track?code=${encodeURIComponent(trackingCode)}`, locale)}
                      className="mt-2 inline-block text-xs font-semibold underline"
                    >
                      {t.facilities.formCard.trackReservationLink}
                    </Link>
                  </FormAlert>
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
