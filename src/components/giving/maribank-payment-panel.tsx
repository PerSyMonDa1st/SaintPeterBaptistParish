"use client";

import {
  Check,
  ChevronDown,
  Clock,
  Copy,
  Download,
  QrCode,
  ShieldCheck,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { FormAlert, FormField, Input, getFieldDescribedBy } from "@/components/ui/form";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { localizePath } from "@/i18n/config";
import { useLocale } from "@/i18n/context";
import { interpolate } from "@/i18n/format";
import { DIRECT_GIVING_CHANNELS } from "@/lib/giving-channels";

export interface MariBankPaymentSession {
  trackingCode: string;
  baseAmountCentavos: number;
  amountCentavos: number;
  expiresAt: string | null;
  qrDataUrl: string | null;
  qrImageUrl: string;
  isDynamicQr: boolean;
  accountLast4: string;
  status?: string;
}

export interface MariBankConfirmedPayload {
  trackingCode: string;
  status: string;
  orNumber: string | null;
  receiptPdfUrl: string | null;
  publicStatusNote?: string;
  paymentStatus?: string;
  updatedAt?: string;
  settledAmountCentavos?: number;
}

function formatPhpSymbol(centavos: number): string {
  return `₱${(centavos / 100).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function MariBankPaymentPanel({
  session,
  onConfirmed,
  onReset,
  showTrackLink = true,
}: {
  session: MariBankPaymentSession;
  onConfirmed?: (confirmed: MariBankConfirmedPayload) => void;
  onReset?: () => void;
  showTrackLink?: boolean;
}) {
  const { locale, t } = useLocale();
  const toast = useToast();
  const copy = t.give.form.maribankPanel;

  const [copiedAmt, setCopiedAmt] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number>(() => {
    if (!session.expiresAt) return 0;
    return Math.max(0, Math.floor((new Date(session.expiresAt).getTime() - Date.now()) / 1000));
  });
  const [confirmed, setConfirmed] = useState<MariBankConfirmedPayload | null>(null);
  const [expired, setExpired] = useState(session.status === "EXPIRED");

  const [claimOpen, setClaimOpen] = useState(session.status === "EXPIRED");
  const [claimRef, setClaimRef] = useState("");
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);

  useEffect(() => {
    setConfirmed(null);
    setExpired(session.status === "EXPIRED");
    setClaimOpen(session.status === "EXPIRED");
    setClaimError(null);
    if (!session.expiresAt) {
      setRemainingSec(0);
      return;
    }
    const updateClock = () => {
      const next = Math.max(
        0,
        Math.floor((new Date(session.expiresAt!).getTime() - Date.now()) / 1000)
      );
      setRemainingSec(next);
      if (next === 0) setExpired(true);
    };
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, [session.expiresAt, session.status, session.trackingCode]);

  const pollStatus = useCallback(async () => {
    if (confirmed) return;
    try {
      const res = await fetch(
        `/api/public/track/${encodeURIComponent(session.trackingCode)}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        trackingCode: string;
        status: string;
        paymentStatus?: string;
        orNumber?: string | null;
        receiptPdfUrl: string | null;
        publicStatusNote?: string;
        updatedAt?: string;
      };

      const isPaid =
        data.status === "CONFIRMED" ||
        data.paymentStatus === "PAID" ||
        Boolean(data.receiptPdfUrl);

      if (isPaid) {
        const nextConfirmed: MariBankConfirmedPayload = {
          trackingCode: data.trackingCode,
          status: data.status,
          paymentStatus: data.paymentStatus,
          orNumber: data.orNumber ?? null,
          receiptPdfUrl: data.receiptPdfUrl,
          publicStatusNote: data.publicStatusNote,
          updatedAt: data.updatedAt,
        };
        setConfirmed(nextConfirmed);
        onConfirmed?.(nextConfirmed);
      } else if (data.status === "EXPIRED" || data.paymentStatus === "EXPIRED") {
        setExpired(true);
        setClaimOpen(true);
      }
    } catch {
      // Transient polling error; retry on next tick
    }
  }, [confirmed, onConfirmed, session.trackingCode]);

  useEffect(() => {
    if (confirmed || expired) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void pollStatus();
      }
    }, 5000);
    return () => window.clearInterval(interval);
  }, [confirmed, expired, pollStatus]);

  async function copyExactAmount() {
    try {
      await navigator.clipboard.writeText((session.amountCentavos / 100).toFixed(2));
      setCopiedAmt(true);
      window.setTimeout(() => setCopiedAmt(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  async function submitClaim(e: React.FormEvent) {
    e.preventDefault();
    const cleanRef = claimRef.trim();
    if (cleanRef.length < 6) {
      setClaimError(copy.claimErrorRequired);
      return;
    }
    setClaimError(null);
    setClaiming(true);
    try {
      const res = await fetch(
        `/api/public/payments/${encodeURIComponent(session.trackingCode)}/claim`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ referenceNo: cleanRef }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        trackingCode?: string;
        status?: string;
        orNumber?: string;
        settledAmountCentavos?: number;
        receiptPdfUrl?: string;
      };
      if (!res.ok) {
        const msg = data.error ?? t.give.form.errors.genericFailed;
        setClaimError(msg);
        toast.error(msg);
        return;
      }

      const nextConfirmed: MariBankConfirmedPayload = {
        trackingCode: data.trackingCode ?? session.trackingCode,
        status: data.status ?? "CONFIRMED",
        orNumber: data.orNumber ?? null,
        receiptPdfUrl: data.receiptPdfUrl ?? null,
        settledAmountCentavos: data.settledAmountCentavos,
      };
      setConfirmed(nextConfirmed);
      setExpired(false);
      toast.success(interpolate(copy.claimSuccess, { orNumber: data.orNumber ?? "" }));
      onConfirmed?.(nextConfirmed);
    } catch {
      const msg = t.give.form.errors.genericFailed;
      setClaimError(msg);
      toast.error(msg);
    } finally {
      setClaiming(false);
    }
  }

  if (confirmed) {
    return (
      <div className="space-y-4 rounded-2xl border border-olive/35 bg-olive-wash p-5 text-sm sm:p-6">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-olive text-walnut-ink">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-1">
            <h3 className="font-serif text-lg font-medium text-ink">{copy.confirmedTitle}</h3>
            <p className="text-xs text-ink-secondary">
              {t.give.form.trackingCodeLabel}{" "}
              <span className="font-mono font-semibold text-ink">{confirmed.trackingCode}</span>
            </p>
            {confirmed.orNumber && (
              <p className="text-xs text-ink-secondary">
                {copy.confirmedReceiptLabel}{" "}
                <span className="font-mono font-semibold text-ink">{confirmed.orNumber}</span>
              </p>
            )}
            {confirmed.settledAmountCentavos !== undefined && (
              <p className="text-xs font-medium text-ink">
                {formatPhpSymbol(confirmed.settledAmountCentavos)}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {confirmed.receiptPdfUrl && (
            <a
              href={confirmed.receiptPdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-olive px-5 py-2.5 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{copy.downloadPdf}</span>
            </a>
          )}
          {showTrackLink && (
            <Link
              href={localizePath(`/track?code=${encodeURIComponent(confirmed.trackingCode)}`, locale)}
              className="inline-flex items-center whitespace-nowrap rounded-full border border-olive bg-paper px-4 py-2 text-xs font-semibold text-olive transition-colors hover:bg-limestone"
            >
              {t.give.form.trackAndDownload}
            </Link>
          )}
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center whitespace-nowrap rounded-full border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-umber transition-colors hover:bg-travertine"
            >
              {copy.resetButton}
            </button>
          )}
        </div>
      </div>
    );
  }

  const qrSrc = session.qrDataUrl ?? session.qrImageUrl ?? DIRECT_GIVING_CHANNELS.maribankQr.imagePath;
  const centavoDiff = session.amountCentavos - session.baseAmountCentavos;

  return (
    <div className="space-y-5 rounded-2xl border border-chiseled bg-limestone p-5 text-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-parchment pb-4">
        <div>
          <p className="font-serif text-xs italic text-brass-deep">{copy.eyebrow}</p>
          <h3 className="mt-0.5 font-serif text-xl font-normal text-ink">{copy.title}</h3>
          <p className="mt-1 text-xs text-muted-stone">
            {t.give.form.trackingCodeLabel}{" "}
            <span className="font-mono font-semibold text-ink">{session.trackingCode}</span>
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-brass/30 bg-brass-wash px-3 py-1 text-xs font-semibold text-brass-deep">
          <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{session.isDynamicQr ? copy.dynamicBadge : copy.staticBadge}</span>
        </span>
      </div>

      <div className="grid gap-5 sm:grid-cols-12 sm:items-center">
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-chiseled bg-paper p-4 text-center sm:col-span-5">
          <div className="overflow-hidden rounded-xl border border-parchment bg-white p-2 shadow-2xs">
            <Image
              unoptimized
              src={qrSrc}
              alt={t.give.form.maribankQrAlt}
              width={200}
              height={200}
              className="h-44 w-44 object-contain"
            />
          </div>
          <a
            href={qrSrc}
            download={`spbp-maribank-qr-${session.trackingCode}.png`}
            className="inline-flex items-center gap-1.5 rounded-full border border-chiseled bg-limestone px-3.5 py-1.5 text-xs font-semibold text-umber transition-colors hover:border-brass hover:bg-travertine"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.give.form.saveQr}</span>
          </a>
        </div>

        <div className="space-y-4 sm:col-span-7">
          <div className="rounded-2xl border border-chiseled bg-paper p-4">
            <div className="text-xs font-medium text-muted-stone">{copy.exactAmountLabel}</div>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
              <span className="tabular-nums font-serif text-3xl font-medium text-ink">
                {formatPhpSymbol(session.amountCentavos)}
              </span>
              <button
                type="button"
                onClick={copyExactAmount}
                className="inline-flex items-center gap-1.5 rounded-full border border-chiseled bg-limestone px-3.5 py-1.5 text-xs font-semibold text-umber transition-colors hover:border-brass hover:bg-travertine"
              >
                {copiedAmt ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-olive" aria-hidden="true" />
                    <span>{t.give.form.copied}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{copy.copyAmount}</span>
                  </>
                )}
              </button>
            </div>
            {centavoDiff > 0 && (
              <p className="mt-1.5 text-xs text-muted-stone">
                {interpolate(copy.amountBreakdown, {
                  base: formatPhpSymbol(session.baseAmountCentavos),
                  cents: `+₱${(centavoDiff / 100).toFixed(2)}`,
                })}
              </p>
            )}
          </div>

          <p className="text-xs leading-relaxed text-ink-secondary">{t.give.form.maribankHelp}</p>
          <p className="text-xs font-medium text-muted-stone">
            {interpolate(copy.accountEnding, { last4: session.accountLast4 })}
          </p>

          {!expired ? (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-parchment bg-paper px-3.5 py-2.5 text-xs text-ink-secondary">
              <Spinner className="h-3.5 w-3.5 text-umber" />
              <span className="flex-1">{copy.pollingNote}</span>
              {session.expiresAt && (
                <span className="tabular-nums inline-flex items-center gap-1 font-semibold text-umber">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{interpolate(copy.expiresIn, { countdown: formatCountdown(remainingSec) })}</span>
                </span>
              )}
            </div>
          ) : (
            <FormAlert tone="info">{copy.expiredLabel}</FormAlert>
          )}
        </div>
      </div>

      <div className="border-t border-parchment pt-4">
        <button
          type="button"
          onClick={() => setClaimOpen((v) => !v)}
          aria-expanded={claimOpen}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-umber underline decoration-brass underline-offset-4 hover:text-ink"
        >
          <span>{copy.claimToggle}</span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${claimOpen ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>

        {claimOpen && (
          <form
            onSubmit={submitClaim}
            noValidate
            className="mt-4 space-y-3 rounded-2xl border border-chiseled bg-paper p-4"
          >
            <div className="text-xs font-semibold text-ink">{copy.claimTitle}</div>
            <p className="text-xs leading-relaxed text-muted-stone">{copy.claimSubtitle}</p>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <FormField
                id={`claim-ref-${session.trackingCode}`}
                label={copy.claimRefLabel}
                required
                error={claimError ?? undefined}
                className="flex-1"
              >
                <Input
                  id={`claim-ref-${session.trackingCode}`}
                  type="text"
                  maxLength={128}
                  value={claimRef}
                  onChange={(e) => {
                    setClaimRef(e.target.value);
                    if (claimError) setClaimError(null);
                  }}
                  invalid={Boolean(claimError)}
                  aria-describedby={getFieldDescribedBy(
                    `claim-ref-${session.trackingCode}`,
                    claimError ?? undefined
                  )}
                  placeholder={copy.claimRefPlaceholder}
                />
              </FormField>
              <button
                type="submit"
                disabled={claiming}
                className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-umber px-5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
              >
                {claiming && <Spinner className="h-3.5 w-3.5" />}
                <span>{claiming ? copy.claiming : copy.claimSubmit}</span>
              </button>
            </div>
          </form>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {showTrackLink && (
          <Link
            href={localizePath(`/track?code=${encodeURIComponent(session.trackingCode)}`, locale)}
            className="inline-flex items-center whitespace-nowrap rounded-full border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-umber transition-colors hover:bg-travertine"
          >
            {t.give.form.trackAndDownload}
          </Link>
        )}
        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center whitespace-nowrap rounded-full border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-muted-stone transition-colors hover:bg-travertine hover:text-ink"
          >
            {copy.resetButton}
          </button>
        )}
      </div>
    </div>
  );
}
