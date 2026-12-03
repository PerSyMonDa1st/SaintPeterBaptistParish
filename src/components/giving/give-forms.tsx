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

const MODE_OPTIONS = [
  { key: "BANK", label: "GCash / QR Ph / Bank Transfer" },
  { key: "PLEDGE", label: "Recurring Pledge" },
] as const;

const FUNDS_CACHE_KEY = "public:funds";

export function GiveForms() {
  const toast = useToast();
  const initialFunds = getCached<FundOption[]>(FUNDS_CACHE_KEY);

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
      setError("Enter a valid PHP amount greater than 0.");
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "BANK") {
        if (!proofFile) throw new Error("Please attach your transfer screenshot or PDF.");
        if (proofFile.size > MAX_ATTACHMENT_BYTES) {
          throw new Error(
            `Proof file exceeds the ${MAX_ATTACHMENT_MB} MB upload limit. Please compress or choose a smaller file.`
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
        if (!res.ok) throw new Error(data.error ?? "Submission failed");
        setResult({ trackingCode: data.trackingCode!, status: data.status! });
        toast.success(`Donation proof submitted. Tracking code: ${data.trackingCode}`);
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
        if (!res.ok) throw new Error(data.error ?? "Pledge failed");
        setResult({ trackingCode: data.trackingCode!, status: data.status! });
        toast.success(`Pledge registered. Tracking code: ${data.trackingCode}`);
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Failed to submit";
      setError(errMsg);
      toast.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  }

  const modeIndex = MODE_OPTIONS.findIndex((opt) => opt.key === mode);
  const numericAmount = Number.isFinite(Number(amountPesos)) && Number(amountPesos) > 0 ? Number(amountPesos) : 0;
  const selectedFund = funds.find((f) => f.id === fundId);

  return (
    <Card
      eyebrow="Online Offering Form"
      title="Give Online to San Pedro Bautista Parish"
      subtitle="No account required. Send via GCash or scan our MariBank InstaPay / QR Ph code, upload your receipt screenshot, or set up a Recurring Pledge."
    >
      <div
        role="tablist"
        aria-label="Giving mode"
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
          {MODE_OPTIONS.map((opt) => {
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
              Parish Fund
            </label>
            <select
              id="give-fund"
              value={fundId}
              onChange={(e) => setFundId(e.target.value)}
              required
              disabled={loadingFunds && funds.length === 0}
              className="w-full rounded-xl border px-4 py-3"
            >
              {loadingFunds && funds.length === 0 ? (
                <option value="">Loading parish funds...</option>
              ) : (
                funds.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.code})
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label htmlFor="give-amount" className="mb-2 block text-xs font-semibold text-ink-secondary">
              Amount (PHP)
            </label>
            <input
              id="give-amount"
              type="number"
              inputMode="decimal"
              min="1"
              step="0.01"
              required
              placeholder="Enter desired amount"
              value={amountPesos}
              onChange={(e) => setAmountPesos(e.target.value)}
              className="tabular-nums w-full rounded-xl border px-4 py-3 font-medium"
            />
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="give-donor-name" className="mb-2 block text-xs font-semibold text-ink-secondary">
              Donor Name
            </label>
            <input
              id="give-donor-name"
              type="text"
              required={!isAnonymous}
              disabled={isAnonymous && mode !== "PLEDGE"}
              value={isAnonymous && mode !== "PLEDGE" ? "Anonymous" : donorName}
              onChange={(e) => setDonorName(e.target.value)}
              className="w-full rounded-xl border px-4 py-3 disabled:bg-travertine disabled:text-muted-stone"
              placeholder="Juan Dela Cruz"
            />
          </div>
          <div>
            <label htmlFor="give-donor-email" className="mb-2 block text-xs font-semibold text-ink-secondary">
              Email (for Official Receipt)
            </label>
            <input
              id="give-donor-email"
              type="email"
              value={donorEmail}
              onChange={(e) => setDonorEmail(e.target.value)}
              className="w-full rounded-xl border px-4 py-3"
              placeholder="juan@example.com"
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
            <span>Give anonymously (displays &ldquo;Anonymous&rdquo; on Official Receipt)</span>
          </label>
        )}

        <TransitionPanel activeIndex={modeIndex}>
          <div className="space-y-5 rounded-2xl border border-parchment bg-limestone p-5">
            <div>
              <div className="text-xs font-semibold text-ink-secondary">
                Direct Transfer Channels
              </div>
              <p className="mt-1 text-xs text-muted-stone">
                Send your offering via GCash or scan/save the MariBank InstaPay QR code below, then attach your proof of payment.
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
                    Send your offering via GCash Express Send, then enter the reference number and attach your screenshot below.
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
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy GCash Number</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-col items-center gap-3 rounded-2xl border border-chiseled bg-paper p-4 text-center">
                <div className="text-xs font-semibold text-umber">
                  {DIRECT_GIVING_CHANNELS.maribankQr.label}
                </div>
                <div className="overflow-hidden rounded-xl border border-parchment bg-white p-2 shadow-2xs">
                  <Image
                    src={DIRECT_GIVING_CHANNELS.maribankQr.imagePath}
                    alt="MariBank InstaPay QR code for San Pedro Bautista Parish donations"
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
                  <span>Save QR Image</span>
                </a>
                <p className="text-[11px] leading-relaxed text-muted-stone">
                  Scan or save QR to transfer from MariBank, GCash, Maya, BDO, BPI, LandBank, or any InstaPay bank app.
                </p>
              </div>
            </div>

            <div className="grid gap-5 border-t border-parchment pt-5 sm:grid-cols-2">
              <div>
                <label htmlFor="give-bank-ref" className="mb-2 block text-xs font-semibold text-ink-secondary">
                  Transfer / GCash Reference No.
                </label>
                <input
                  id="give-bank-ref"
                  type="text"
                  value={bankRef}
                  onChange={(e) => setBankRef(e.target.value)}
                  className="w-full rounded-xl border px-4 py-3"
                  placeholder="GCash / InstaPay Ref No."
                />
              </div>
              <div>
                <label htmlFor="give-proof" className="mb-2 block text-xs font-semibold text-ink-secondary">
                  Proof of Payment (JPG/PNG/WebP/PDF, max {MAX_ATTACHMENT_MB}MB)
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
                Frequency
              </label>
              <select
                id="give-frequency"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as typeof frequency)}
                className="w-full rounded-xl border px-4 py-3"
              >
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="ANNUAL">Annual</option>
              </select>
            </div>
            <div>
              <label htmlFor="give-start-date" className="mb-2 block text-xs font-semibold text-ink-secondary">
                Start Date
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
            Optional Phone / Notes
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <input
              type="text"
              value={donorPhone}
              onChange={(e) => setDonorPhone(e.target.value)}
              className="w-full rounded-xl border px-4 py-3"
              placeholder="+63 9XX XXX XXXX"
              aria-label="Mobile phone number"
            />
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border px-4 py-3"
              placeholder="Memo / dedication"
              aria-label="Offering memo or dedication"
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
              <span>Recorded. Status: {result.status}</span>
            </div>
            <p className="text-xs">
              Tracking Code: <span className="font-mono font-semibold">{result.trackingCode}</span>
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <a
                href={`/track?code=${encodeURIComponent(result.trackingCode)}`}
                className="whitespace-nowrap rounded-full border border-olive bg-paper px-4 py-2 text-xs font-semibold text-olive transition-colors hover:bg-limestone"
              >
                Track &amp; Download Receipt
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
                {selectedFund ? selectedFund.name : "Designated Parish Offering"}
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
                    ? "Uploading & Sending..."
                    : "Sending Pledge..."
                  : mode === "BANK"
                    ? "Submit Donation"
                    : "Submit Pledge"}
              </span>
              {!submitting && <ArrowUpRight className="h-4 w-4" aria-hidden="true" />}
            </button>
          </Magnetic>
        </div>
      </form>
    </Card>
  );
}
