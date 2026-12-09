"use client";

import { AlertCircle, ArrowRight, Download, Search, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { MariBankPaymentPanel } from "@/components/giving/maribank-payment-panel";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import { InView, Magnetic } from "@/components/motion-primitives";
import { Card, StatusBadge } from "@/components/ui/card";
import { FormAlert } from "@/components/ui/form";
import { SectionLoader, Spinner } from "@/components/ui/spinner";
import { localizePath } from "@/i18n/config";
import { useLocale } from "@/i18n/context";
import { formatLocalizedDateTime, formatStatusLabel, interpolate } from "@/i18n/format";
import { focusFirstInvalidField, isValidTrackingCode } from "@/lib/form-validation";

interface TrackResult {
  entityType: string;
  trackingCode: string;
  title: string;
  status: string;
  paymentStatus?: string;
  publicStatusNote: string;
  submittedAt: string;
  updatedAt: string;
  orNumber?: string | null;
  receiptPdfUrl: string | null;
  payment?: {
    donationId: string;
    channel: string;
    status: string;
    baseAmountCentavos: number;
    amountCentavos: number;
    expiresAt: string | null;
    canClaimByReference: boolean;
    qrDataUrl: string | null;
    qrImageUrl: string;
    isDynamicQr: boolean;
    accountLast4: string;
  };
}

export function TrackClient() {
  const { locale, t } = useLocale();
  const formRef = useRef<HTMLFormElement | null>(null);
  const [code, setCode] = useState("");
  const [result, setResult] = useState<TrackResult | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const validateCode = useCallback(
    (value: string): string | null => {
      const clean = value.trim();
      if (!clean) {
        return t.common.forms.validation.trackingCodeRequired;
      }
      if (!isValidTrackingCode(clean)) {
        return t.common.forms.validation.invalidTrackingCode;
      }
      return null;
    },
    [t.common.forms.validation.invalidTrackingCode, t.common.forms.validation.trackingCodeRequired]
  );

  const lookup = useCallback(
    async (targetCode: string) => {
      const validationMsg = validateCode(targetCode);
      if (validationMsg) {
        setFieldError(validationMsg);
        focusFirstInvalidField(formRef.current);
        return;
      }
      const clean = targetCode.trim();
      setFieldError(null);
      setLoading(true);
      setError(null);
      setResult(null);
      try {
        const res = await fetch(`/api/public/track/${encodeURIComponent(clean)}`);
        const data = (await res.json()) as TrackResult & { error?: string };
        if (!res.ok) {
          setError(data.error ?? t.track.lookupCard.notFound);
          return;
        }
        setResult(data);
      } catch {
        setError(t.track.lookupCard.lookupError);
      } finally {
        setLoading(false);
      }
    },
    [t.track.lookupCard.lookupError, t.track.lookupCard.notFound, validateCode]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initial = params.get("code");
    if (initial) {
      setCode(initial);
      void lookup(initial);
    }
  }, [lookup]);

  useEffect(() => {
    if (result?.trackingCode) {
      void lookup(result.trackingCode);
    }
    // Re-fetch already displayed lookup card when the visitor switches language
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);

  return (
    <div>
      <PublicPageHero
        eyebrow={t.track.hero.eyebrow}
        title={t.track.hero.title}
        description={t.track.hero.description}
        image="/images/chapel-evening.jpg"
        imageAlt={t.track.hero.imageAlt}
      />

      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
          <div className="space-y-6 lg:col-span-8">
            <InView>
              <Card
                eyebrow={t.track.lookupCard.eyebrow}
                title={t.track.lookupCard.title}
                subtitle={t.track.lookupCard.subtitle}
              >
                <form
                  ref={formRef}
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    void lookup(code);
                  }}
                  className="space-y-2"
                >
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <div className="relative flex-1">
                      <Search
                        className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ash-stone"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={code}
                        onChange={(e) => {
                          setCode(e.target.value);
                          if (fieldError) setFieldError(null);
                        }}
                        onBlur={() => {
                          if (code.trim()) {
                            setFieldError(validateCode(code));
                          }
                        }}
                        placeholder={t.track.lookupCard.placeholder}
                        aria-label={t.track.lookupCard.inputAria}
                        aria-invalid={fieldError ? "true" : undefined}
                        aria-describedby={fieldError ? "track-code-error" : undefined}
                        className="w-full rounded-full border border-chiseled bg-limestone py-3.5 pl-11 pr-5 text-sm text-ink placeholder:text-ash-stone focus:bg-paper"
                        required
                      />
                    </div>
                    <Magnetic intensity={0.12} range={72}>
                      <button
                        type="submit"
                        disabled={loading}
                        className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-full bg-umber px-7 py-3.5 text-sm font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60 sm:w-auto"
                      >
                        {loading && <Spinner className="h-4 w-4" />}
                        <span>
                          {loading ? t.track.lookupCard.checking : t.track.lookupCard.submit}
                        </span>
                        {!loading && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                      </button>
                    </Magnetic>
                  </div>

                  {fieldError && (
                    <p
                      id="track-code-error"
                      role="alert"
                      className="flex items-start gap-1.5 pl-2 text-xs font-medium text-crimson-deep"
                    >
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{fieldError}</span>
                    </p>
                  )}
                </form>

                {error && (
                  <FormAlert tone="error" className="mt-5">
                    {error}
                  </FormAlert>
                )}
              </Card>
            </InView>

            {loading && !result && (
              <Card>
                <SectionLoader label={t.track.lookupCard.loadingResult} rows={3} />
              </Card>
            )}

            {result && (
              <InView>
                <Card
                  title={result.title}
                  subtitle={interpolate(t.track.resultCard.trackingCodeSubtitle, {
                    code: result.trackingCode,
                  })}
                >
                  <div className="space-y-5 text-sm">
                    <div className="flex items-center justify-between border-b border-parchment pb-4">
                      <span className="font-medium text-muted-stone">
                        {t.track.resultCard.currentStatus}
                      </span>
                      <StatusBadge
                        status={result.status}
                        label={formatStatusLabel(result.status, locale)}
                      />
                    </div>
                    <p className="rounded-2xl border border-parchment bg-limestone p-5 text-ink">
                      {result.publicStatusNote}
                    </p>
                    <div className="tabular-nums flex flex-wrap gap-x-6 gap-y-1.5 text-xs text-muted-stone">
                      <span>
                        {t.track.resultCard.submittedLabel}{" "}
                        {formatLocalizedDateTime(result.submittedAt, locale)}
                      </span>
                      <span>
                        {t.track.resultCard.updatedLabel}{" "}
                        {formatLocalizedDateTime(result.updatedAt, locale)}
                      </span>
                    </div>
                    {result.receiptPdfUrl && (
                      <a
                        href={result.receiptPdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-olive px-6 py-3 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.track.resultCard.downloadPdf}</span>
                      </a>
                    )}
                    {result.payment && (
                      <MariBankPaymentPanel
                        session={{
                          trackingCode: result.trackingCode,
                          baseAmountCentavos: result.payment.baseAmountCentavos,
                          amountCentavos: result.payment.amountCentavos,
                          expiresAt: result.payment.expiresAt,
                          qrDataUrl: result.payment.qrDataUrl,
                          qrImageUrl: result.payment.qrImageUrl,
                          isDynamicQr: result.payment.isDynamicQr,
                          accountLast4: result.payment.accountLast4,
                          status: result.payment.status,
                        }}
                        showTrackLink={false}
                        onConfirmed={() => {
                          void lookup(result.trackingCode);
                        }}
                      />
                    )}
                  </div>
                </Card>
              </InView>
            )}
          </div>

          <InView className="lg:sticky lg:top-24 lg:col-span-4">
            <aside className="space-y-5 rounded-3xl border border-chiseled bg-travertine p-6 sm:p-8">
              <div className="flex items-center gap-2 text-xs font-semibold text-olive">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>{t.track.guideSidebar.badge}</span>
              </div>
              <h2 className="font-serif text-2xl font-normal text-ink">
                {t.track.guideSidebar.title}
              </h2>
              <ul className="space-y-3 border-t border-chiseled pt-4 text-xs leading-relaxed text-ink-secondary">
                <li>
                  <span className="font-semibold text-umber">
                    {t.track.guideSidebar.bullet1Prefix}
                  </span>
                  {t.track.guideSidebar.bullet1Body}
                </li>
                <li>
                  <span className="font-semibold text-umber">
                    {t.track.guideSidebar.bullet2Prefix1}
                  </span>
                  {t.track.guideSidebar.bullet2Middle}
                  <span className="font-semibold text-umber">
                    {t.track.guideSidebar.bullet2Prefix2}
                  </span>
                  {t.track.guideSidebar.bullet2Body}
                </li>
              </ul>
              <div className="flex flex-col gap-1 border-t border-chiseled pt-4 text-xs font-semibold">
                <Link href={localizePath("/give", locale)} className="inline-flex items-center gap-1.5 py-1 text-umber hover:text-ink">
                  <span>{t.track.guideSidebar.giveLink}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link href={localizePath("/sacraments", locale)} className="inline-flex items-center gap-1.5 py-1 text-umber hover:text-ink">
                  <span>{t.track.guideSidebar.sacramentsLink}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </aside>
          </InView>
        </div>
      </div>
    </div>
  );
}
