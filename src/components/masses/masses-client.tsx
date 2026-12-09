"use client";

import { AlertCircle, ArrowUpRight, CalendarDays, Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  MariBankPaymentPanel,
  type MariBankPaymentSession,
} from "@/components/giving/maribank-payment-panel";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import {
  AnimatedBackground,
  Disclosure,
  DisclosureContent,
  InView,
  Magnetic,
} from "@/components/motion-primitives";
import { Card } from "@/components/ui/card";
import {
  FormAlert,
  FormField,
  FormSection,
  Input,
  Textarea,
  getFieldDescribedBy,
} from "@/components/ui/form";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { localizePath } from "@/i18n/config";
import { localizeMassScheduleTitle } from "@/i18n/content-overlays";
import { useLocale } from "@/i18n/context";
import { formatDayOfWeek, formatMassLanguage, interpolate } from "@/i18n/format";
import { getCached, setCached } from "@/lib/client-cache";
import {
  type FieldErrors,
  focusFirstInvalidField,
  isDateNotInPast,
  isValidEmail,
  isValidIsoDate,
  isValidPersonName,
  isValidTimeHhMm,
  parseApiFormError,
  parseNonNegativeCentavos,
} from "@/lib/form-validation";
import { todayPhtDateString } from "@/lib/time-slots";
import { cn } from "@/lib/utils";

export interface MassScheduleRow {
  id: string;
  title: string;
  dayOfWeek: number | null;
  specialDate: string | null;
  startTimePht: string;
  language: string;
}

type MassIntentionField =
  | "targetMassDate"
  | "targetMassTime"
  | "offeredFor"
  | "requestedByName"
  | "requestedByEmail"
  | "stipendPesos";

const MASS_SCHEDULES_CACHE_KEY = "public:mass-schedules";

export function MassesClient({
  initialSchedules: propInitialSchedules,
}: {
  initialSchedules?: MassScheduleRow[];
}) {
  const { locale, t } = useLocale();
  const toast = useToast();
  const formRef = useRef<HTMLFormElement | null>(null);
  const cachedSchedules = getCached<MassScheduleRow[]>(MASS_SCHEDULES_CACHE_KEY);
  const initialSchedules =
    propInitialSchedules !== undefined ? propInitialSchedules : cachedSchedules;
  const initialSelected = initialSchedules
    ? (initialSchedules.find((s) => s.startTimePht.slice(0, 5) === "09:00") ?? initialSchedules[0])
    : undefined;
  const todayPht = todayPhtDateString();

  const intentionCategories = useMemo(
    () => [
      { value: "THANKSGIVING", label: t.masses.intentionCard.categories.THANKSGIVING },
      { value: "SOUL", label: t.masses.intentionCard.categories.SOUL },
      { value: "PETITION", label: t.masses.intentionCard.categories.PETITION },
      { value: "HEALING", label: t.masses.intentionCard.categories.HEALING },
      { value: "BIRTHDAY", label: t.masses.intentionCard.categories.BIRTHDAY },
      { value: "ANNIVERSARY", label: t.masses.intentionCard.categories.ANNIVERSARY },
    ],
    [t]
  );

  const [schedules, setSchedules] = useState<MassScheduleRow[]>(() => initialSchedules ?? []);
  const [loadingSchedules, setLoadingSchedules] = useState(initialSchedules === undefined);
  const [refreshingSchedules, setRefreshingSchedules] = useState(false);
  const [dayFilter, setDayFilter] = useState<"all" | "sunday" | "weekday">("all");
  const [selectedScheduleId, setSelectedScheduleId] = useState<string | null>(
    () => initialSelected?.id ?? null
  );
  const [targetMassDate, setTargetMassDate] = useState(() => todayPhtDateString());
  const [targetMassTime, setTargetMassTime] = useState(
    () => initialSelected?.startTimePht.slice(0, 5) ?? "09:00"
  );
  const [intentionType, setIntentionType] = useState("THANKSGIVING");
  const [offeredFor, setOfferedFor] = useState("");
  const [requestedByName, setRequestedByName] = useState("");
  const [requestedByEmail, setRequestedByEmail] = useState("");
  const [stipendPesos, setStipendPesos] = useState("0");
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    }
    return `mass-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`.slice(0, 32);
  });
  const [paymentSession, setPaymentSession] = useState<MariBankPaymentSession | null>(null);
  const [result, setResult] = useState<{ trackingCode: string; hadStipend: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<MassIntentionField>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (propInitialSchedules !== undefined) {
      setCached<MassScheduleRow[]>(MASS_SCHEDULES_CACHE_KEY, propInitialSchedules);
    }
    const hasSeededData =
      propInitialSchedules !== undefined ||
      getCached<MassScheduleRow[]>(MASS_SCHEDULES_CACHE_KEY) !== undefined;
    if (hasSeededData) {
      if (propInitialSchedules === undefined) setRefreshingSchedules(true);
    } else {
      setLoadingSchedules(true);
    }
    if (propInitialSchedules !== undefined) {
      setLoadingSchedules(false);
      return;
    }
    fetch("/api/public/masses/schedules")
      .then((r) => r.json())
      .then((d: { schedules?: MassScheduleRow[] }) => {
        const loaded = d.schedules ?? [];
        setSchedules(loaded);
        setCached<MassScheduleRow[]>(MASS_SCHEDULES_CACHE_KEY, loaded);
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
  }, [propInitialSchedules]);

  const visibleSchedules = useMemo(() => {
    if (dayFilter === "sunday") return schedules.filter((s) => s.dayOfWeek === 0);
    if (dayFilter === "weekday") return schedules.filter((s) => s.dayOfWeek !== 0);
    return schedules;
  }, [schedules, dayFilter]);

  function setFieldError(field: MassIntentionField, msg: string | null) {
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

  function clearFieldError(field: MassIntentionField) {
    setFieldError(field, null);
  }

  function validateField(field: MassIntentionField): string | null {
    switch (field) {
      case "targetMassDate":
        if (!isValidIsoDate(targetMassDate)) return t.common.forms.validation.invalidDate;
        if (!isDateNotInPast(targetMassDate, todayPht)) return t.common.forms.validation.dateInPast;
        return null;
      case "targetMassTime":
        return isValidTimeHhMm(targetMassTime) ? null : t.common.forms.validation.invalidTime;
      case "offeredFor": {
        const trimmed = offeredFor.trim();
        if (!trimmed) return t.common.forms.validation.required;
        if (trimmed.length < 2) {
          return interpolate(t.common.forms.validation.minChars, { min: 2 });
        }
        if (trimmed.length > 500) {
          return interpolate(t.common.forms.validation.maxChars, { max: 500 });
        }
        return null;
      }
      case "requestedByName": {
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
      case "requestedByEmail": {
        const trimmed = requestedByEmail.trim();
        if (trimmed && !isValidEmail(trimmed)) return t.common.forms.validation.invalidEmail;
        return null;
      }
      case "stipendPesos":
        return parseNonNegativeCentavos(stipendPesos) === null
          ? t.common.forms.validation.nonNegativeAmount
          : null;
    }
  }

  async function submitIntention(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setPaymentSession(null);

    const fieldsToCheck: MassIntentionField[] = [
      "targetMassDate",
      "targetMassTime",
      "offeredFor",
      "requestedByName",
      "requestedByEmail",
      "stipendPesos",
    ];
    const nextErrors: FieldErrors<MassIntentionField> = {};
    for (const f of fieldsToCheck) {
      const msg = validateField(f);
      if (msg) nextErrors[f] = msg;
    }

    const stipendCentavos = parseNonNegativeCentavos(stipendPesos);
    if (Object.keys(nextErrors).length > 0 || stipendCentavos === null) {
      setFieldErrors(nextErrors);
      setError(t.common.forms.reviewErrors);
      focusFirstInvalidField(formRef.current);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await fetch("/api/public/mass-intentions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          massScheduleId: selectedScheduleId,
          targetMassDate,
          targetMassTime,
          intentionType,
          offeredFor: offeredFor.trim(),
          requestedByName: requestedByName.trim(),
          requestedByEmail: requestedByEmail.trim() || null,
          stipendCentavos,
          ...(stipendCentavos > 0
            ? { paymentMethod: "MARIBANK_QRPH", idempotencyKey }
            : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        trackingCode?: string;
        status?: string;
        payment?: {
          baseAmountCentavos: number;
          amountCentavos: number;
          expiresAt: string | null;
          qrDataUrl: string | null;
          qrImageUrl: string;
          isDynamicQr: boolean;
          accountLast4: string;
        };
        error?: string;
        details?: Record<string, string[]>;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<MassIntentionField>(data, {
          fallback: t.masses.intentionCard.errors.submitFailed,
          validationFallback: t.common.forms.reviewErrors,
          fieldMap: {
            targetMassDate: "targetMassDate",
            targetMassTime: "targetMassTime",
            offeredFor: "offeredFor",
            requestedByName: "requestedByName",
            requestedByEmail: "requestedByEmail",
            stipendCentavos: "stipendPesos",
          },
          fieldMessages: {
            targetMassDate: t.common.forms.validation.invalidDate,
            targetMassTime: t.common.forms.validation.invalidTime,
            offeredFor: interpolate(t.common.forms.validation.minChars, { min: 2 }),
            requestedByName: t.common.forms.validation.invalidName,
            requestedByEmail: t.common.forms.validation.invalidEmail,
            stipendPesos: t.common.forms.validation.nonNegativeAmount,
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
      if (data.payment && data.trackingCode) {
        setPaymentSession({
          trackingCode: data.trackingCode,
          baseAmountCentavos: data.payment.baseAmountCentavos,
          amountCentavos: data.payment.amountCentavos,
          expiresAt: data.payment.expiresAt,
          qrDataUrl: data.payment.qrDataUrl,
          qrImageUrl: data.payment.qrImageUrl,
          isDynamicQr: data.payment.isDynamicQr,
          accountLast4: data.payment.accountLast4,
          status: data.status,
        });
      } else {
        setResult({ trackingCode: data.trackingCode!, hadStipend: stipendCentavos > 0 });
      }
      setOfferedFor("");
      setIdempotencyKey(
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `mass-${Date.now()}`
      );
      toast.success(
        interpolate(t.masses.intentionCard.toasts.submitted, { code: data.trackingCode ?? "" })
      );
    } catch {
      const errMsg = t.masses.intentionCard.errors.networkError;
      setError(errMsg);
      toast.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <PublicPageHero
        eyebrow={t.masses.hero.eyebrow}
        title={t.masses.hero.title}
        description={t.masses.hero.description}
        image="/images/liturgy-altar.jpg"
        imageAlt={t.masses.hero.imageAlt}
      />

      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
          <InView className="lg:sticky lg:top-24 lg:col-span-5">
            <Card
              eyebrow={t.masses.scheduleCard.eyebrow}
              title={t.masses.scheduleCard.title}
              subtitle={t.masses.scheduleCard.subtitle}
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
                      ["all", t.masses.scheduleCard.tabs.all],
                      ["sunday", t.masses.scheduleCard.tabs.sunday],
                      ["weekday", t.masses.scheduleCard.tabs.weekday],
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
                  <InlineRefreshBadge label={t.masses.scheduleCard.refreshing} />
                </div>
              )}

              {loadingSchedules ? (
                <SectionLoader label={t.masses.scheduleCard.loading} rows={4} />
              ) : visibleSchedules.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-chiseled bg-limestone p-8 text-center text-sm text-muted-stone">
                  {t.masses.scheduleCard.empty}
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
                            clearFieldError("targetMassTime");
                          }}
                          className={cn(
                            "flex w-full items-center justify-between gap-3 rounded-xl px-3 py-3.5 text-left transition-colors",
                            isSelected ? "bg-brass-wash" : "hover:bg-limestone"
                          )}
                        >
                          <div>
                            <div className="font-serif text-base font-medium text-ink">
                              {s.dayOfWeek !== null
                                ? formatDayOfWeek(s.dayOfWeek, locale)
                                : s.specialDate}
                            </div>
                            <div className="mt-0.5 text-xs text-muted-stone">
                              {localizeMassScheduleTitle(s.title, locale)} (
                              {formatMassLanguage(s.language, locale)})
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
              eyebrow={t.masses.intentionCard.eyebrow}
              title={t.masses.intentionCard.title}
              subtitle={t.masses.intentionCard.subtitle}
            >
              {paymentSession ? (
                <MariBankPaymentPanel
                  session={paymentSession}
                  onReset={() => {
                    setPaymentSession(null);
                    setStipendPesos("0");
                  }}
                />
              ) : (
                <form ref={formRef} noValidate onSubmit={submitIntention} className="space-y-6 text-sm">
                <div className="grid gap-5 sm:grid-cols-2">
                  <FormField
                    id="mass-date"
                    label={t.masses.intentionCard.massDateLabel}
                    required
                    error={fieldErrors.targetMassDate}
                  >
                    <Input
                      id="mass-date"
                      type="date"
                      min={todayPht}
                      required
                      value={targetMassDate}
                      onChange={(e) => {
                        setTargetMassDate(e.target.value);
                        clearFieldError("targetMassDate");
                      }}
                      onBlur={() => setFieldError("targetMassDate", validateField("targetMassDate"))}
                      invalid={Boolean(fieldErrors.targetMassDate)}
                      aria-describedby={getFieldDescribedBy(
                        "mass-date",
                        fieldErrors.targetMassDate
                      )}
                    />
                  </FormField>

                  <FormField
                    id="mass-time"
                    label={t.masses.intentionCard.massTimeLabel}
                    required
                    hint={selectedScheduleId ? t.masses.intentionCard.selectedScheduleHint : undefined}
                    error={fieldErrors.targetMassTime}
                  >
                    <Input
                      id="mass-time"
                      type="time"
                      required
                      value={targetMassTime}
                      onChange={(e) => {
                        setTargetMassTime(e.target.value);
                        setSelectedScheduleId(null);
                        clearFieldError("targetMassTime");
                      }}
                      onBlur={() => setFieldError("targetMassTime", validateField("targetMassTime"))}
                      invalid={Boolean(fieldErrors.targetMassTime)}
                      aria-describedby={getFieldDescribedBy(
                        "mass-time",
                        fieldErrors.targetMassTime,
                        selectedScheduleId ? t.masses.intentionCard.selectedScheduleHint : undefined
                      )}
                    />
                  </FormField>
                </div>

                <div>
                  <label className="mb-2.5 block text-xs font-semibold text-ink-secondary">
                    {t.masses.intentionCard.categoryLabel}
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
                      {intentionCategories.map((cat) => (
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

                <FormField
                  id="mass-offered-for"
                  label={t.masses.intentionCard.offeredForLabel}
                  required
                  charCount={{ current: offeredFor.length, max: 500 }}
                  error={fieldErrors.offeredFor}
                >
                  <Textarea
                    id="mass-offered-for"
                    required
                    rows={3}
                    maxLength={500}
                    placeholder={t.masses.intentionCard.offeredForPlaceholder}
                    value={offeredFor}
                    onChange={(e) => {
                      setOfferedFor(e.target.value);
                      clearFieldError("offeredFor");
                    }}
                    onBlur={() => setFieldError("offeredFor", validateField("offeredFor"))}
                    invalid={Boolean(fieldErrors.offeredFor)}
                    aria-describedby={getFieldDescribedBy(
                      "mass-offered-for",
                      fieldErrors.offeredFor
                    )}
                  />
                </FormField>

                <div className="grid gap-5 sm:grid-cols-2">
                  <FormField
                    id="mass-requested-by"
                    label={t.masses.intentionCard.requestedByLabel}
                    required
                    error={fieldErrors.requestedByName}
                  >
                    <Input
                      id="mass-requested-by"
                      type="text"
                      autoComplete="name"
                      required
                      placeholder={t.masses.intentionCard.requestedByPlaceholder}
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
                        "mass-requested-by",
                        fieldErrors.requestedByName
                      )}
                    />
                  </FormField>

                  <FormField
                    id="mass-email"
                    label={t.masses.intentionCard.emailLabel}
                    error={fieldErrors.requestedByEmail}
                  >
                    <Input
                      id="mass-email"
                      type="email"
                      autoComplete="email"
                      placeholder={t.masses.intentionCard.emailPlaceholder}
                      value={requestedByEmail}
                      onChange={(e) => {
                        setRequestedByEmail(e.target.value);
                        clearFieldError("requestedByEmail");
                      }}
                      onBlur={() =>
                        setFieldError("requestedByEmail", validateField("requestedByEmail"))
                      }
                      invalid={Boolean(fieldErrors.requestedByEmail)}
                      aria-describedby={getFieldDescribedBy(
                        "mass-email",
                        fieldErrors.requestedByEmail
                      )}
                    />
                  </FormField>
                </div>

                <FormSection>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <label
                        htmlFor="mass-stipend"
                        className="block text-xs font-semibold text-ink-secondary"
                      >
                        {t.masses.intentionCard.stipendLabel}
                      </label>
                      <p className="mt-0.5 text-xs text-muted-stone">
                        {t.masses.intentionCard.stipendHint}
                      </p>
                    </div>
                    <div className="shrink-0">
                      <Input
                        id="mass-stipend"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="1"
                        placeholder="0"
                        leftAdornment="₱"
                        hideNumberSpinners
                        uiSize="sm"
                        wrapperClassName="w-full sm:w-44"
                        value={stipendPesos}
                        onChange={(e) => {
                          setStipendPesos(e.target.value);
                          clearFieldError("stipendPesos");
                        }}
                        onBlur={() => setFieldError("stipendPesos", validateField("stipendPesos"))}
                        invalid={Boolean(fieldErrors.stipendPesos)}
                        aria-describedby={getFieldDescribedBy(
                          "mass-stipend",
                          fieldErrors.stipendPesos
                        )}
                        className="tabular-nums text-right font-medium"
                      />
                    </div>
                  </div>

                  {fieldErrors.stipendPesos && (
                    <p
                      id="mass-stipend-error"
                      role="alert"
                      className="flex items-start gap-1.5 text-xs font-medium text-crimson-deep"
                    >
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{fieldErrors.stipendPesos}</span>
                    </p>
                  )}

                  <Disclosure open={Number(stipendPesos) > 0}>
                    <DisclosureContent>
                      <div className="space-y-2 border-t border-parchment pt-4 text-xs leading-relaxed text-muted-stone">
                        <p>{t.masses.intentionCard.stipendAutoNote}</p>
                      </div>
                    </DisclosureContent>
                  </Disclosure>
                </FormSection>

                {error && <FormAlert tone="error">{error}</FormAlert>}

                {result && (
                  <FormAlert tone="success">
                    <p className="font-semibold">
                      {t.masses.intentionCard.submittedPrefix}{" "}
                      <span className="font-mono">{result.trackingCode}</span>
                    </p>
                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      <Link
                        href={localizePath(`/track?code=${encodeURIComponent(result.trackingCode)}`, locale)}
                        className="inline-flex items-center whitespace-nowrap rounded-full border border-olive bg-paper px-4 py-1.5 text-xs font-semibold text-olive transition-colors hover:bg-limestone"
                      >
                        {t.masses.intentionCard.trackIntentionLink}
                      </Link>
                    </div>
                  </FormAlert>
                )}

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-parchment pt-5">
                  <span className="inline-flex items-center gap-2 text-xs text-muted-stone">
                    <CalendarDays className="h-4 w-4 text-brass-deep" aria-hidden="true" />
                    {t.masses.intentionCard.syncNote}
                  </span>
                  <Magnetic intensity={0.14} range={84}>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-umber px-7 py-3.5 text-sm font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
                    >
                      {submitting && <Spinner className="h-4 w-4" />}
                      <span>
                        {submitting
                          ? t.masses.intentionCard.submitting
                          : Number(stipendPesos) > 0
                            ? t.masses.intentionCard.submitWithStipend
                            : t.masses.intentionCard.submit}
                      </span>
                      {!submitting && <ArrowUpRight className="h-4 w-4" aria-hidden="true" />}
                    </button>
                  </Magnetic>
                </div>
                </form>
              )}
            </Card>
          </InView>
        </div>
      </div>
    </div>
  );
}
