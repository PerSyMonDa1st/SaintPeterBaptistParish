"use client";

import { ArrowUpRight, HeartHandshake } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  MariBankPaymentPanel,
  type MariBankPaymentSession,
} from "@/components/giving/maribank-payment-panel";
import {
  AnimatedBackground,
  AnimatedNumber,
  Magnetic,
  TransitionPanel,
} from "@/components/motion-primitives";
import { Card } from "@/components/ui/card";
import {
  CheckboxCard,
  FormAlert,
  FormField,
  FormSection,
  Input,
  Select,
  getFieldDescribedBy,
} from "@/components/ui/form";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { localizePath } from "@/i18n/config";
import { localizeFund } from "@/i18n/content-overlays";
import { useLocale } from "@/i18n/context";
import { formatStatusLabel, interpolate } from "@/i18n/format";
import { getCached, setCached } from "@/lib/client-cache";
import {
  type FieldErrors,
  focusFirstInvalidField,
  isDateNotInPast,
  isValidEmail,
  isValidIsoDate,
  isValidPersonName,
  isValidPhone,
  parseApiFormError,
  parsePositiveCentavos,
  sanitizePhMobileInput,
} from "@/lib/form-validation";
import { todayPhtDateString } from "@/lib/time-slots";
import { cn } from "@/lib/utils";

export interface GiveFundOption {
  id: string;
  code: string;
  name: string;
  description: string | null;
}

export interface GiveFormsProps {
  initialFunds?: GiveFundOption[];
  selectedFundId?: string;
  onFundSelect?: (fundId: string) => void;
  onSubmitted?: () => void;
}

type GiveField =
  | "fundId"
  | "amountPesos"
  | "donorName"
  | "donorEmail"
  | "donorPhone"
  | "startDate"
  | "notes";

const FUNDS_CACHE_KEY = "public:funds";

function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return `spbp-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`.slice(0, 32);
}

export function GiveForms({
  initialFunds: propInitialFunds,
  selectedFundId,
  onFundSelect,
  onSubmitted,
}: GiveFormsProps) {
  const { locale, t } = useLocale();
  const toast = useToast();
  const formRef = useRef<HTMLFormElement | null>(null);
  const cachedFunds = getCached<GiveFundOption[]>(FUNDS_CACHE_KEY);
  const seededFunds =
    propInitialFunds && propInitialFunds.length > 0 ? propInitialFunds : cachedFunds;
  const todayPht = todayPhtDateString();

  const modeOptions = [
    { key: "BANK", label: t.give.form.modes.BANK },
    { key: "PLEDGE", label: t.give.form.modes.PLEDGE },
  ] as const;

  const [funds, setFunds] = useState<GiveFundOption[]>(() => seededFunds ?? []);
  const [loadingFunds, setLoadingFunds] = useState(seededFunds === undefined);
  const [mode, setMode] = useState<"BANK" | "PLEDGE">("BANK");
  const [fundId, setFundId] = useState(
    () => selectedFundId || seededFunds?.[0]?.id || ""
  );
  const [donorName, setDonorName] = useState("");
  const [donorEmail, setDonorEmail] = useState("");
  const [donorPhone, setDonorPhone] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [amountPesos, setAmountPesos] = useState("");
  const [frequency, setFrequency] = useState<"WEEKLY" | "MONTHLY" | "QUARTERLY" | "ANNUAL">(
    "MONTHLY"
  );
  const [startDate, setStartDate] = useState(() => todayPhtDateString());
  const [notes, setNotes] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => createIdempotencyKey());
  const [activeSession, setActiveSession] = useState<MariBankPaymentSession | null>(null);
  const [result, setResult] = useState<{ trackingCode: string; status: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<GiveField>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (propInitialFunds && propInitialFunds.length > 0) {
      setFunds(propInitialFunds);
      setCached<GiveFundOption[]>(FUNDS_CACHE_KEY, propInitialFunds);
      setLoadingFunds(false);
      setFundId((prev) => prev || propInitialFunds[0].id);
      return;
    }

    fetch("/api/public/funds")
      .then((r) => r.json())
      .then((d: { funds?: GiveFundOption[] }) => {
        const list = d.funds ?? [];
        setFunds(list);
        setCached<GiveFundOption[]>(FUNDS_CACHE_KEY, list);
        if (list[0]) setFundId((prev) => prev || list[0].id);
      })
      .catch(() => {})
      .finally(() => {
        setLoadingFunds(false);
      });
  }, [propInitialFunds]);

  useEffect(() => {
    if (selectedFundId) {
      setFundId(selectedFundId);
    }
  }, [selectedFundId]);

  function setFieldError(field: GiveField, msg: string | null) {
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

  function clearFieldError(field: GiveField) {
    setFieldError(field, null);
  }

  function handleModeChange(next: "BANK" | "PLEDGE") {
    if (next === mode) return;
    setMode(next);
    setFieldErrors({});
    setError(null);
    setResult(null);
    setActiveSession(null);
  }

  function resetDonationForm() {
    setActiveSession(null);
    setResult(null);
    setError(null);
    setAmountPesos("");
    setNotes("");
    setIdempotencyKey(createIdempotencyKey());
  }

  function validateField(field: GiveField): string | null {
    switch (field) {
      case "fundId":
        return fundId ? null : t.common.forms.validation.selectFund;
      case "amountPesos": {
        const trimmed = amountPesos.trim();
        if (!trimmed) return t.common.forms.validation.required;
        const rawNum = Number(trimmed);
        if (Number.isFinite(rawNum) && rawNum > 0 && rawNum < 1) {
          return interpolate(t.common.forms.validation.minAmountPhp, { min: 1 });
        }
        if (parsePositiveCentavos(trimmed, 100) === null) {
          return t.common.forms.validation.positiveAmount;
        }
        return null;
      }
      case "donorName": {
        if (mode === "BANK" && isAnonymous) return null;
        const trimmed = donorName.trim();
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
      case "donorEmail": {
        const trimmed = donorEmail.trim();
        if (trimmed && !isValidEmail(trimmed)) {
          return t.common.forms.validation.invalidEmail;
        }
        return null;
      }
      case "donorPhone": {
        const trimmed = donorPhone.trim();
        if (trimmed && !isValidPhone(trimmed)) {
          return t.common.forms.validation.invalidPhone;
        }
        return null;
      }
      case "notes": {
        if (mode !== "BANK") return null;
        if (notes.trim().length > 500) {
          return interpolate(t.common.forms.validation.maxChars, { max: 500 });
        }
        return null;
      }
      case "startDate": {
        if (mode !== "PLEDGE") return null;
        if (!isValidIsoDate(startDate)) return t.common.forms.validation.invalidDate;
        if (!isDateNotInPast(startDate, todayPht)) {
          return t.common.forms.validation.dateInPast;
        }
        return null;
      }
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);

    const fieldsToCheck: GiveField[] =
      mode === "BANK"
        ? ["fundId", "amountPesos", "donorName", "donorEmail", "donorPhone", "notes"]
        : ["fundId", "amountPesos", "donorName", "donorEmail", "donorPhone", "startDate"];

    const nextErrors: FieldErrors<GiveField> = {};
    for (const f of fieldsToCheck) {
      const msg = validateField(f);
      if (msg) nextErrors[f] = msg;
    }

    const centavos = parsePositiveCentavos(amountPesos, 100);
    if (Object.keys(nextErrors).length > 0 || centavos === null) {
      setFieldErrors(nextErrors);
      setError(t.common.forms.reviewErrors);
      focusFirstInvalidField(formRef.current);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      if (mode === "BANK") {
        const res = await fetch("/api/public/donations/maribank-session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fundId,
            donorName: isAnonymous ? "Anonymous" : donorName.trim(),
            donorEmail: donorEmail.trim() || null,
            donorPhone: donorPhone.trim() || null,
            isAnonymous,
            baseAmountCentavos: centavos,
            notes: notes.trim() || null,
            idempotencyKey,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as Partial<MariBankPaymentSession> & {
          error?: string;
          details?: Record<string, string[]>;
        };
        if (!res.ok || !data.trackingCode || !data.amountCentavos) {
          const parsed = parseApiFormError<GiveField>(data, {
            fallback: t.give.form.errors.submissionFailed,
            validationFallback: t.common.forms.reviewErrors,
            fieldMap: {
              fundId: "fundId",
              donorName: "donorName",
              donorEmail: "donorEmail",
              donorPhone: "donorPhone",
              baseAmountCentavos: "amountPesos",
              notes: "notes",
            },
            fieldMessages: {
              fundId: t.common.forms.validation.selectFund,
              amountPesos: interpolate(t.common.forms.validation.minAmountPhp, { min: 1 }),
              donorName: t.common.forms.validation.invalidName,
              donorEmail: t.common.forms.validation.invalidEmail,
              donorPhone: t.common.forms.validation.invalidPhone,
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
        setActiveSession({
          trackingCode: data.trackingCode,
          baseAmountCentavos: data.baseAmountCentavos ?? data.amountCentavos,
          amountCentavos: data.amountCentavos,
          expiresAt: data.expiresAt ?? null,
          qrDataUrl: data.qrDataUrl ?? null,
          qrImageUrl: data.qrImageUrl ?? "/images/maribank-qr.png",
          isDynamicQr: Boolean(data.isDynamicQr),
          accountLast4: data.accountLast4 ?? "2400",
          status: data.status,
        });
        toast.success(
          interpolate(t.give.form.toasts.donationSuccess, { code: data.trackingCode })
        );
        onSubmitted?.();
      } else {
        const res = await fetch("/api/public/pledges", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fundId,
            donorName: donorName.trim(),
            donorEmail: donorEmail.trim() || null,
            donorPhone: donorPhone.trim() || null,
            amountCentavos: centavos,
            frequency,
            startDate,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          trackingCode?: string;
          status?: string;
          error?: string;
          details?: Record<string, string[]>;
        };
        if (!res.ok) {
          const parsed = parseApiFormError<GiveField>(data, {
            fallback: t.give.form.errors.pledgeFailed,
            validationFallback: t.common.forms.reviewErrors,
            fieldMap: {
              fundId: "fundId",
              donorName: "donorName",
              donorEmail: "donorEmail",
              donorPhone: "donorPhone",
              amountCentavos: "amountPesos",
              startDate: "startDate",
            },
            fieldMessages: {
              fundId: t.common.forms.validation.selectFund,
              amountPesos: interpolate(t.common.forms.validation.minAmountPhp, { min: 1 }),
              donorName: t.common.forms.validation.invalidName,
              donorEmail: t.common.forms.validation.invalidEmail,
              donorPhone: t.common.forms.validation.invalidPhone,
              startDate: t.common.forms.validation.invalidDate,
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
        setResult({ trackingCode: data.trackingCode!, status: data.status! });
        toast.success(
          interpolate(t.give.form.toasts.pledgeSuccess, { code: data.trackingCode ?? "" })
        );
        onSubmitted?.();
      }
    } catch {
      const errMsg = t.give.form.errors.genericFailed;
      setError(errMsg);
      toast.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  }

  const modeIndex = modeOptions.findIndex((opt) => opt.key === mode);
  const numericAmount =
    Number.isFinite(Number(amountPesos)) && Number(amountPesos) > 0
      ? Number(amountPesos)
      : 0;
  const localizedFunds = funds.map((f) => localizeFund(f, locale));
  const selectedFund = localizedFunds.find((f) => f.id === fundId);

  return (
    <Card
      eyebrow={t.give.form.eyebrow}
      title={t.give.form.title}
      subtitle={t.give.form.subtitle}
    >
      <div
        role="tablist"
        aria-label={t.give.form.modeAriaLabel}
        className="mb-7 inline-flex w-full flex-col gap-1 rounded-2xl border border-chiseled bg-travertine p-1.5 sm:w-auto sm:flex-row sm:flex-wrap"
      >
        <AnimatedBackground
          value={mode}
          onValueChange={(next) => {
            if (next === "BANK" || next === "PLEDGE") {
              handleModeChange(next);
            }
          }}
          className="rounded-xl bg-umber shadow-xs"
          transition={{ type: "spring", bounce: 0.1, duration: 0.16 }}
        >
          {modeOptions.map((opt) => {
            const active = mode === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                role="tab"
                aria-selected={active}
                data-id={opt.key}
                className={cn(
                  "w-full whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors sm:w-auto",
                  active ? "text-walnut-ink" : "text-muted-stone hover:text-ink"
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </AnimatedBackground>
      </div>

      {mode === "BANK" && activeSession ? (
        <MariBankPaymentPanel
          session={activeSession}
          onConfirmed={() => onSubmitted?.()}
          onReset={resetDonationForm}
        />
      ) : (
        <form ref={formRef} noValidate onSubmit={handleSubmit} className="space-y-6 text-sm">
          <div className="grid gap-5 sm:grid-cols-2">
            <FormField
              id="give-fund"
              label={t.give.form.fundLabel}
              required
              error={fieldErrors.fundId}
            >
              <Select
                id="give-fund"
                value={fundId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setFundId(nextId);
                  onFundSelect?.(nextId);
                  clearFieldError("fundId");
                }}
                loading={loadingFunds && funds.length === 0}
                disabled={loadingFunds && funds.length === 0}
                invalid={Boolean(fieldErrors.fundId)}
                aria-describedby={getFieldDescribedBy("give-fund", fieldErrors.fundId)}
                required
              >
                {loadingFunds && localizedFunds.length === 0 ? (
                  <option value="">{t.give.form.loadingFunds}</option>
                ) : (
                  localizedFunds.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.code})
                    </option>
                  ))
                )}
              </Select>
            </FormField>

            <FormField
              id="give-amount"
              label={t.give.form.amountLabel}
              required
              error={fieldErrors.amountPesos}
            >
              <Input
                id="give-amount"
                type="number"
                inputMode="decimal"
                min="1"
                step="0.01"
                required
                leftAdornment="₱"
                hideNumberSpinners
                placeholder={t.give.form.amountPlaceholder}
                value={amountPesos}
                onChange={(e) => {
                  setAmountPesos(e.target.value);
                  clearFieldError("amountPesos");
                }}
                onBlur={() => setFieldError("amountPesos", validateField("amountPesos"))}
                invalid={Boolean(fieldErrors.amountPesos)}
                aria-describedby={getFieldDescribedBy("give-amount", fieldErrors.amountPesos)}
                className="tabular-nums font-medium"
              />
            </FormField>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <FormField
              id="give-donor-name"
              label={t.give.form.donorNameLabel}
              required={mode === "PLEDGE" || !isAnonymous}
              optionalLabel={isAnonymous && mode !== "PLEDGE" ? t.common.forms.optional : undefined}
              error={fieldErrors.donorName}
            >
              <Input
                id="give-donor-name"
                type="text"
                autoComplete="name"
                required={mode === "PLEDGE" || !isAnonymous}
                disabled={isAnonymous && mode !== "PLEDGE"}
                value={isAnonymous && mode !== "PLEDGE" ? t.give.form.anonymousValueLabel : donorName}
                onChange={(e) => {
                  setDonorName(e.target.value);
                  clearFieldError("donorName");
                }}
                onBlur={() => setFieldError("donorName", validateField("donorName"))}
                invalid={Boolean(fieldErrors.donorName)}
                aria-describedby={getFieldDescribedBy("give-donor-name", fieldErrors.donorName)}
                placeholder={t.give.form.donorNamePlaceholder}
              />
            </FormField>

            <FormField
              id="give-donor-email"
              label={t.give.form.donorEmailLabel}
              optionalLabel={t.common.forms.optional}
              error={fieldErrors.donorEmail}
            >
              <Input
                id="give-donor-email"
                type="email"
                autoComplete="email"
                value={donorEmail}
                onChange={(e) => {
                  setDonorEmail(e.target.value);
                  clearFieldError("donorEmail");
                }}
                onBlur={() => setFieldError("donorEmail", validateField("donorEmail"))}
                invalid={Boolean(fieldErrors.donorEmail)}
                aria-describedby={getFieldDescribedBy("give-donor-email", fieldErrors.donorEmail)}
                placeholder={t.give.form.donorEmailPlaceholder}
              />
            </FormField>
          </div>

          {mode !== "PLEDGE" && (
            <CheckboxCard
              checked={isAnonymous}
              onChange={(e) => {
                const checked = e.target.checked;
                setIsAnonymous(checked);
                if (checked) clearFieldError("donorName");
              }}
              label={t.give.form.anonymousCheckbox}
            />
          )}

          <TransitionPanel activeIndex={modeIndex}>
            <div className="rounded-2xl border border-parchment bg-limestone p-4 text-xs leading-relaxed text-ink-secondary">
              <div className="font-semibold text-umber">{t.give.form.maribankQrLabel}</div>
              <p className="mt-1">{t.give.form.maribankHelp}</p>
            </div>

            <FormSection className="space-y-0">
              <div className="grid gap-5 sm:grid-cols-2">
                <FormField id="give-frequency" label={t.give.form.frequencyLabel} required>
                  <Select
                    id="give-frequency"
                    value={frequency}
                    onChange={(e) => setFrequency(e.target.value as typeof frequency)}
                  >
                    <option value="WEEKLY">{t.give.form.frequencies.WEEKLY}</option>
                    <option value="MONTHLY">{t.give.form.frequencies.MONTHLY}</option>
                    <option value="QUARTERLY">{t.give.form.frequencies.QUARTERLY}</option>
                    <option value="ANNUAL">{t.give.form.frequencies.ANNUAL}</option>
                  </Select>
                </FormField>

                <FormField
                  id="give-start-date"
                  label={t.give.form.startDateLabel}
                  required
                  error={fieldErrors.startDate}
                >
                  <Input
                    id="give-start-date"
                    type="date"
                    min={todayPht}
                    required={mode === "PLEDGE"}
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      clearFieldError("startDate");
                    }}
                    onBlur={() => setFieldError("startDate", validateField("startDate"))}
                    invalid={Boolean(fieldErrors.startDate)}
                    aria-describedby={getFieldDescribedBy("give-start-date", fieldErrors.startDate)}
                  />
                </FormField>
              </div>
            </FormSection>
          </TransitionPanel>

          <div className={cn("grid gap-5", mode === "BANK" && "sm:grid-cols-2")}>
            <FormField
              id="give-donor-phone"
              label={t.give.form.phoneLabel}
              optionalLabel={t.common.forms.optional}
              error={fieldErrors.donorPhone}
            >
              <Input
                id="give-donor-phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={11}
                value={donorPhone}
                onChange={(e) => {
                  setDonorPhone(sanitizePhMobileInput(e.target.value));
                  clearFieldError("donorPhone");
                }}
                onBlur={() => setFieldError("donorPhone", validateField("donorPhone"))}
                invalid={Boolean(fieldErrors.donorPhone)}
                aria-describedby={getFieldDescribedBy("give-donor-phone", fieldErrors.donorPhone)}
                placeholder={t.give.form.phonePlaceholder}
                aria-label={t.give.form.phoneAriaLabel}
              />
            </FormField>

            {mode === "BANK" && (
              <FormField
                id="give-notes"
                label={t.give.form.notesLabel}
                optionalLabel={t.common.forms.optional}
                charCount={{ current: notes.length, max: 500 }}
                error={fieldErrors.notes}
              >
                <Input
                  id="give-notes"
                  type="text"
                  maxLength={500}
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value);
                    clearFieldError("notes");
                  }}
                  invalid={Boolean(fieldErrors.notes)}
                  aria-describedby={getFieldDescribedBy("give-notes", fieldErrors.notes)}
                  placeholder={t.give.form.notesPlaceholder}
                  aria-label={t.give.form.notesAriaLabel}
                />
              </FormField>
            )}
          </div>

          {error && <FormAlert tone="error">{error}</FormAlert>}

          {result && (
            <FormAlert
              tone="success"
              title={interpolate(t.give.form.recordedStatusPrefix, {
                status: formatStatusLabel(result.status, locale),
              })}
            >
              <p>
                {t.give.form.trackingCodeLabel}{" "}
                <span className="font-mono font-semibold">{result.trackingCode}</span>
              </p>
              <div className="pt-2">
                <Link
                  href={localizePath(`/track?code=${encodeURIComponent(result.trackingCode)}`, locale)}
                  className="inline-flex items-center whitespace-nowrap rounded-full border border-olive bg-paper px-4 py-2 text-xs font-semibold text-olive transition-colors hover:bg-limestone"
                >
                  {t.give.form.trackAndDownload}
                </Link>
              </div>
            </FormAlert>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-parchment pt-6">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-chiseled bg-travertine text-umber">
                <HeartHandshake className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <div className="text-xs text-muted-stone">
                  {selectedFund ? selectedFund.name : t.give.form.defaultFundDisplay}
                </div>
                <div className="font-serif text-2xl font-medium text-ink">
                  <AnimatedNumber
                    value={numericAmount}
                    format={(v) =>
                      `₱${v.toLocaleString("en-PH", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}`
                    }
                  />
                </div>
              </div>
            </div>

            <Magnetic intensity={0.14} range={84}>
              <button
                type="submit"
                disabled={submitting || !fundId}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-umber px-7 py-3.5 text-sm font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
              >
                {submitting && <Spinner className="h-4 w-4" />}
                <span>
                  {submitting
                    ? mode === "BANK"
                      ? t.give.form.submittingDonation
                      : t.give.form.submittingPledge
                    : mode === "BANK"
                      ? t.give.form.submitDonation
                      : t.give.form.submitPledge}
                </span>
                {!submitting && <ArrowUpRight className="h-4 w-4" aria-hidden="true" />}
              </button>
            </Magnetic>
          </div>
        </form>
      )}
    </Card>
  );
}
