"use client";

import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  HeartHandshake,
  Smartphone,
} from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import {
  AnimatedBackground,
  AnimatedNumber,
  Magnetic,
  TransitionPanel,
} from "@/components/motion-primitives";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { localizeFund } from "@/i18n/content-overlays";
import { useLocale } from "@/i18n/context";
import { formatStatusLabel, interpolate } from "@/i18n/format";
import { getCached, setCached } from "@/lib/client-cache";
import { DIRECT_GIVING_CHANNELS } from "@/lib/giving-channels";
import { cn } from "@/lib/utils";

const MAX_ATTACHMENT_MB = Number(process.env.NEXT_PUBLIC_MAX_ATTACHMENT_MB) || 10;
const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_MB * 1024 * 1024;

interface FundOption {
  id: string;
  code: string;
  name: string;
  description: string | null;
}

const FUNDS_CACHE_KEY = "public:funds";

export function GiveForms() {
  const { locale, t } = useLocale();
  const toast = useToast();
  const initialFunds = getCached<FundOption[]>(FUNDS_CACHE_KEY);

  const modeOptions = [
    { key: "BANK", label: t.give.form.modes.BANK },
    { key: "PLEDGE", label: t.give.form.modes.PLEDGE },
  ] as const;

  const [funds, setFunds] = useState<FundOption[]>(() => initialFunds ?? []);
  const [loadingFunds, setLoadingFunds] = useState(initialFunds === undefined);
  const [mode, setMode] = useState<"BANK" | "PLEDGE">("BANK");
  const [fundId, setFundId] = useState(() => initialFunds?.[0]?.id ?? "");
  const [donorName, setDonorName] = useState("");
  const [donorEmail, setDonorEmail] = useState("");
  const [donorPhone, setDonorPhone] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [amountPesos, setAmountPesos] = useState("");
  const [bankRef, setBankRef] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [copiedGcash, setCopiedGcash] = useState(false);
  const [frequency, setFrequency] = useState<"WEEKLY" | "MONTHLY" | "QUARTERLY" | "ANNUAL">("MONTHLY");
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [result, setResult] = useState<{ trackingCode: string; status: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch("/api/public/funds")
      .then((r) => r.json())
      .then((d: { funds?: FundOption[] }) => {
        const list = d.funds ?? [];
        setFunds(list);
        setCached<FundOption[]>(FUNDS_CACHE_KEY, list);
        if (list[0]) setFundId((prev) => prev || list[0].id);
      })
      .catch(() => {})
      .finally(() => {
        setLoadingFunds(false);
      });
  }, []);

  async function copyGcashNumber() {
    try {
      await navigator.clipboard.writeText(DIRECT_GIVING_CHANNELS.gcash.number);
      setCopiedGcash(true);
      setTimeout(() => setCopiedGcash(false), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    const centavos = Math.round(Number(amountPesos) * 100);
    if (!Number.isFinite(centavos) || centavos <= 0) {
      setError(t.give.form.errors.invalidAmount);
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "BANK") {
        if (!proofFile) throw new Error(t.give.form.errors.missingProof);
        if (proofFile.size > MAX_ATTACHMENT_BYTES) {
          throw new Error(
            interpolate(t.give.form.errors.fileTooLarge, { maxMb: MAX_ATTACHMENT_MB })
          );
        }
        const fd = new FormData();
        fd.set("fundId", fundId);
        fd.set("donorName", isAnonymous ? "Anonymous" : donorName);
        if (donorEmail) fd.set("donorEmail", donorEmail);
        if (donorPhone) fd.set("donorPhone", donorPhone);
        fd.set("isAnonymous", String(isAnonymous));
        fd.set("amountCentavos", String(centavos));
        if (bankRef) fd.set("externalPaymentRef", bankRef);
        if (notes) fd.set("notes", notes);
        fd.set("proof", proofFile);

        const res = await fetch("/api/public/donations/manual-bank", { method: "POST", body: fd });
        const data = (await res.json()) as { trackingCode?: string; status?: string; error?: string };
        if (!res.ok) throw new Error(data.error ?? t.give.form.errors.submissionFailed);
        setResult({ trackingCode: data.trackingCode!, status: data.status! });
        toast.success(
          interpolate(t.give.form.toasts.donationSuccess, { code: data.trackingCode ?? "" })
        );
      } else {
        const res = await fetch("/api/public/pledges", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fundId,
            donorName,
            donorEmail: donorEmail || null,
            donorPhone: donorPhone || null,
            amountCentavos: centavos,
            frequency,
            startDate,
          }),
        });
        const data = (await res.json()) as { trackingCode?: string; status?: string; error?: string };
        if (!res.ok) throw new Error(data.error ?? t.give.form.errors.pledgeFailed);
        setResult({ trackingCode: data.trackingCode!, status: data.status! });
        toast.success(
          interpolate(t.give.form.toasts.pledgeSuccess, { code: data.trackingCode ?? "" })
        );
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : t.give.form.errors.genericFailed;
      setError(errMsg);
      toast.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  }

  const modeIndex = modeOptions.findIndex((opt) => opt.key === mode);
  const numericAmount = Number.isFinite(Number(amountPesos)) && Number(amountPesos) > 0 ? Number(amountPesos) : 0;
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
              setMode(next);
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

      <form onSubmit={handleSubmit} className="space-y-6 text-sm">
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="give-fund" className="mb-2 block text-xs font-semibold text-ink-secondary">
              {t.give.form.fundLabel}
            </label>
            <select
              id="give-fund"
              value={fundId}
              onChange={(e) => setFundId(e.target.value)}
              required
              disabled={loadingFunds && funds.length === 0}
              className="w-full rounded-xl border px-4 py-3"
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
            </select>
          </div>

          <div>
            <label htmlFor="give-amount" className="mb-2 block text-xs font-semibold text-ink-secondary">
              {t.give.form.amountLabel}
            </label>
            <input
              id="give-amount"
              type="number"
              inputMode="decimal"
              min="1"
              step="0.01"
              required
              placeholder={t.give.form.amountPlaceholder}
              value={amountPesos}
              onChange={(e) => setAmountPesos(e.target.value)}
              className="tabular-nums w-full rounded-xl border px-4 py-3 font-medium"
            />
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="give-donor-name" className="mb-2 block text-xs font-semibold text-ink-secondary">
              {t.give.form.donorNameLabel}
            </label>
            <input
              id="give-donor-name"
              type="text"
              required={!isAnonymous}
              disabled={isAnonymous && mode !== "PLEDGE"}
              value={isAnonymous && mode !== "PLEDGE" ? t.give.form.anonymousValueLabel : donorName}
              onChange={(e) => setDonorName(e.target.value)}
              className="w-full rounded-xl border px-4 py-3 disabled:bg-travertine disabled:text-muted-stone"
              placeholder={t.give.form.donorNamePlaceholder}
            />
          </div>
          <div>
            <label htmlFor="give-donor-email" className="mb-2 block text-xs font-semibold text-ink-secondary">
              {t.give.form.donorEmailLabel}
            </label>
            <input
              id="give-donor-email"
              type="email"
              value={donorEmail}
              onChange={(e) => setDonorEmail(e.target.value)}
              className="w-full rounded-xl border px-4 py-3"
              placeholder={t.give.form.donorEmailPlaceholder}
            />
          </div>
        </div>

        {mode !== "PLEDGE" && (
          <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-parchment bg-limestone px-4 py-3 text-xs text-ink-secondary">
            <input
              type="checkbox"
              checked={isAnonymous}
              onChange={(e) => setIsAnonymous(e.target.checked)}
              className="h-4 w-4 accent-umber"
            />
            <span>{t.give.form.anonymousCheckbox}</span>
          </label>
        )}

        <TransitionPanel activeIndex={modeIndex}>
          <div className="space-y-5 rounded-2xl border border-parchment bg-limestone p-5">
            <div>
              <div className="text-xs font-semibold text-ink-secondary">
                {t.give.form.channelsTitle}
              </div>
              <p className="mt-1 text-xs text-muted-stone">
                {t.give.form.channelsSubtitle}
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col justify-between gap-3 rounded-2xl border border-chiseled bg-paper p-4">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-umber">
                    <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{DIRECT_GIVING_CHANNELS.gcash.label}</span>
                  </div>
                  <div className="tabular-nums font-mono text-xl font-semibold tracking-tight text-ink">
                    {DIRECT_GIVING_CHANNELS.gcash.formattedNumber}
                  </div>
                  <p className="text-xs leading-relaxed text-muted-stone">
                    {t.give.form.gcashDescription}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={copyGcashNumber}
                  className="inline-flex w-fit items-center gap-1.5 rounded-full border border-chiseled bg-limestone px-3.5 py-2 text-xs font-semibold text-umber transition-colors hover:border-brass hover:bg-travertine"
                >
                  {copiedGcash ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-olive" aria-hidden="true" />
                      <span>{t.give.form.copied}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.give.form.copyGcash}</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-col items-center gap-3 rounded-2xl border border-chiseled bg-paper p-4 text-center">
                <div className="text-xs font-semibold text-umber">
                  {t.give.form.maribankQrLabel}
                </div>
                <div className="overflow-hidden rounded-xl border border-parchment bg-white p-2 shadow-2xs">
                  <Image
                    src={DIRECT_GIVING_CHANNELS.maribankQr.imagePath}
                    alt={t.give.form.maribankQrAlt}
                    width={184}
                    height={184}
                    className="h-44 w-44 object-contain"
                  />
                </div>
                <a
                  href={DIRECT_GIVING_CHANNELS.maribankQr.imagePath}
                  download={DIRECT_GIVING_CHANNELS.maribankQr.downloadFilename}
                  className="inline-flex items-center gap-1.5 rounded-full border border-chiseled bg-limestone px-3.5 py-1.5 text-xs font-semibold text-umber transition-colors hover:border-brass hover:bg-travertine"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.give.form.saveQr}</span>
                </a>
                <p className="text-[11px] leading-relaxed text-muted-stone">
                  {t.give.form.maribankHelp}
                </p>
              </div>
            </div>

            <div className="grid gap-5 border-t border-parchment pt-5 sm:grid-cols-2">
              <div>
                <label htmlFor="give-bank-ref" className="mb-2 block text-xs font-semibold text-ink-secondary">
                  {t.give.form.bankRefLabel}
                </label>
                <input
                  id="give-bank-ref"
                  type="text"
                  value={bankRef}
                  onChange={(e) => setBankRef(e.target.value)}
                  className="w-full rounded-xl border px-4 py-3"
                  placeholder={t.give.form.bankRefPlaceholder}
                />
              </div>
              <div>
                <label htmlFor="give-proof" className="mb-2 block text-xs font-semibold text-ink-secondary">
                  {interpolate(t.give.form.proofLabel, { maxMb: MAX_ATTACHMENT_MB })}
                </label>
                <input
                  id="give-proof"
                  type="file"
                  required={mode === "BANK"}
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
                  className="mt-1 w-full text-xs text-muted-stone file:mr-3 file:rounded-full file:border file:border-chiseled file:bg-paper file:px-4 file:py-2 file:text-xs file:font-semibold file:text-umber"
                />
              </div>
            </div>
          </div>

          <div className="grid gap-5 rounded-2xl border border-parchment bg-limestone p-5 sm:grid-cols-2">
            <div>
              <label htmlFor="give-frequency" className="mb-2 block text-xs font-semibold text-ink-secondary">
                {t.give.form.frequencyLabel}
              </label>
              <select
                id="give-frequency"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as typeof frequency)}
                className="w-full rounded-xl border px-4 py-3"
              >
                <option value="WEEKLY">{t.give.form.frequencies.WEEKLY}</option>
                <option value="MONTHLY">{t.give.form.frequencies.MONTHLY}</option>
                <option value="QUARTERLY">{t.give.form.frequencies.QUARTERLY}</option>
                <option value="ANNUAL">{t.give.form.frequencies.ANNUAL}</option>
              </select>
            </div>
            <div>
              <label htmlFor="give-start-date" className="mb-2 block text-xs font-semibold text-ink-secondary">
                {t.give.form.startDateLabel}
              </label>
              <input
                id="give-start-date"
                type="date"
                required={mode === "PLEDGE"}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-xl border px-4 py-3"
              />
            </div>
          </div>
        </TransitionPanel>

        <div>
          <label className="mb-2 block text-xs font-semibold text-ink-secondary">
            {t.give.form.optionalContactLabel}
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <input
              type="text"
              value={donorPhone}
              onChange={(e) => setDonorPhone(e.target.value)}
              className="w-full rounded-xl border px-4 py-3"
              placeholder={t.give.form.phonePlaceholder}
              aria-label={t.give.form.phoneAriaLabel}
            />
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border px-4 py-3"
              placeholder={t.give.form.notesPlaceholder}
              aria-label={t.give.form.notesAriaLabel}
            />
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-2xl border border-crimson/25 bg-crimson-wash px-4 py-3 text-sm text-crimson-deep">
            {error}
          </p>
        )}

        {result && (
          <div className="space-y-3 rounded-2xl border border-olive/25 bg-olive-wash p-5 text-olive">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {interpolate(t.give.form.recordedStatusPrefix, {
                  status: formatStatusLabel(result.status, locale),
                })}
              </span>
            </div>
            <p className="text-xs">
              {t.give.form.trackingCodeLabel}{" "}
              <span className="font-mono font-semibold">{result.trackingCode}</span>
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <a
                href={`/track?code=${encodeURIComponent(result.trackingCode)}`}
                className="whitespace-nowrap rounded-full border border-olive bg-paper px-4 py-2 text-xs font-semibold text-olive transition-colors hover:bg-limestone"
              >
                {t.give.form.trackAndDownload}
              </a>
            </div>
          </div>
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
                  format={(v) => `₱${v.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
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
    </Card>
  );
}
