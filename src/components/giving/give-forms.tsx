"use client";

import { ArrowUpRight, CheckCircle2, HeartHandshake } from "lucide-react";
import { useEffect, useState } from "react";
import {
  AnimatedBackground,
  AnimatedNumber,
  Magnetic,
  TransitionPanel,
} from "@/components/motion-primitives";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const MAX_ATTACHMENT_MB = Number(process.env.NEXT_PUBLIC_MAX_ATTACHMENT_MB) || 10;
const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_MB * 1024 * 1024;

interface FundOption {
  id: string;
  code: string;
  name: string;
  description: string | null;
}

const PRESET_AMOUNTS = ["100", "250", "500", "1000", "2500"] as const;

const MODE_OPTIONS = [
  { key: "ONLINE", label: "GCash / Maya / QR Ph / Card" },
  { key: "BANK", label: "Manual Bank Transfer" },
  { key: "PLEDGE", label: "Recurring Pledge" },
] as const;

export function GiveForms() {
  const [funds, setFunds] = useState<FundOption[]>([]);
  const [mode, setMode] = useState<"ONLINE" | "BANK" | "PLEDGE">("ONLINE");
  const [fundId, setFundId] = useState("");
  const [donorName, setDonorName] = useState("");
  const [donorEmail, setDonorEmail] = useState("");
  const [donorPhone, setDonorPhone] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [amountPesos, setAmountPesos] = useState("500");
  const [paymentMethod, setPaymentMethod] = useState<"GCASH" | "MAYA" | "QRPH" | "CARD">("GCASH");
  const [bankRef, setBankRef] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [frequency, setFrequency] = useState<"WEEKLY" | "MONTHLY" | "QUARTERLY" | "ANNUAL">("MONTHLY");
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [result, setResult] = useState<{ trackingCode: string; checkoutUrl?: string; status: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch("/api/public/funds")
      .then((r) => r.json())
      .then((d: { funds?: FundOption[] }) => {
        const list = d.funds ?? [];
        setFunds(list);
        if (list[0]) setFundId(list[0].id);
      })
      .catch(() => {});
  }, []);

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
      if (mode === "ONLINE") {
        const res = await fetch("/api/public/donations/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fundId,
            donorName: isAnonymous ? "Anonymous" : donorName,
            donorEmail: donorEmail || null,
            donorPhone: donorPhone || null,
            isAnonymous,
            amountCentavos: centavos,
            paymentMethod,
            notes: notes || null,
          }),
        });
        const data = (await res.json()) as {
          trackingCode?: string;
          checkoutUrl?: string;
          status?: string;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error ?? "Checkout failed");
        setResult({
          trackingCode: data.trackingCode!,
          checkoutUrl: data.checkoutUrl,
          status: data.status!,
        });
      } else if (mode === "BANK") {
        if (!proofFile) throw new Error("Please attach your bank transfer screenshot or PDF.");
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
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit");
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
      subtitle="No account required. Choose GCash, Maya, QR Ph, Card, Bank Transfer, or a Recurring Pledge."
    >
      <div
        role="tablist"
        aria-label="Giving mode"
        className="mb-7 inline-flex w-full flex-col gap-1 rounded-2xl border border-chiseled bg-travertine p-1.5 sm:w-auto sm:flex-row sm:flex-wrap"
      >
        <AnimatedBackground
          value={mode}
          onValueChange={(next) => {
            if (next === "ONLINE" || next === "BANK" || next === "PLEDGE") {
              setMode(next);
            }
          }}
          className="rounded-xl bg-umber shadow-xs"
          transition={{ type: "spring", bounce: 0.14, duration: 0.36 }}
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
              className="w-full rounded-xl border px-4 py-3"
            >
              {funds.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="give-amount" className="mb-2 block text-xs font-semibold text-ink-secondary">
              Amount (PHP)
            </label>
            <input
              id="give-amount"
              type="number"
              min="1"
              step="0.01"
              required
              value={amountPesos}
              onChange={(e) => setAmountPesos(e.target.value)}
              className="tabular-nums w-full rounded-xl border px-4 py-3 font-medium"
            />
            <div className="mt-2.5 flex flex-wrap gap-2">
              <AnimatedBackground
                value={PRESET_AMOUNTS.includes(amountPesos as (typeof PRESET_AMOUNTS)[number]) ? amountPesos : ""}
                onValueChange={(val) => {
                  if (val) setAmountPesos(val);
                }}
                className="rounded-lg border border-umber bg-brass-wash"
                transition={{ type: "spring", bounce: 0.15, duration: 0.3 }}
              >
                {PRESET_AMOUNTS.map((preset) => {
                  const selected = amountPesos === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      data-id={preset}
                      className={cn(
                        "tabular-nums rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
                        selected
                          ? "border-transparent text-umber"
                          : "border-chiseled bg-limestone text-muted-stone hover:border-brass hover:text-ink"
                      )}
                    >
                      ₱{Number(preset).toLocaleString("en-PH")}
                    </button>
                  );
                })}
              </AnimatedBackground>
            </div>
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
          <div className="rounded-2xl border border-parchment bg-limestone p-5">
            <label htmlFor="give-channel" className="mb-2 block text-xs font-semibold text-ink-secondary">
              Payment Channel
            </label>
            <select
              id="give-channel"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
              className="w-full rounded-xl border px-4 py-3"
            >
              <option value="GCASH">GCash</option>
              <option value="MAYA">Maya</option>
              <option value="QRPH">QR Ph</option>
              <option value="CARD">Credit / Debit Card</option>
            </select>
          </div>

          <div className="grid gap-5 rounded-2xl border border-parchment bg-limestone p-5 sm:grid-cols-2">
            <div>
              <label htmlFor="give-bank-ref" className="mb-2 block text-xs font-semibold text-ink-secondary">
                Bank Reference No.
              </label>
              <input
                id="give-bank-ref"
                type="text"
                value={bankRef}
                onChange={(e) => setBankRef(e.target.value)}
                className="w-full rounded-xl border px-4 py-3"
                placeholder="InstaPay / PESONet Ref"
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
              {result.checkoutUrl && (
                <a
                  href={result.checkoutUrl}
                  className="whitespace-nowrap rounded-full bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
                >
                  Proceed to Payment Checkout
                </a>
              )}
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
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-umber px-7 py-3.5 text-sm font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
            >
              <span>
                {submitting
                  ? "Submitting..."
                  : mode === "ONLINE"
                    ? "Proceed to Checkout"
                    : "Submit Contribution"}
              </span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </Magnetic>
        </div>
      </form>
    </Card>
  );
}
