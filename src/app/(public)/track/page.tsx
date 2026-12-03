"use client";

import { ArrowRight, Download, Search, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import { InView, Magnetic } from "@/components/motion-primitives";
import { Card, StatusBadge } from "@/components/ui/card";
import { SectionLoader, Spinner } from "@/components/ui/spinner";
import { useLocale } from "@/i18n/context";
import { formatLocalizedDateTime, formatStatusLabel, interpolate } from "@/i18n/format";

interface TrackResult {
  entityType: string;
  trackingCode: string;
  title: string;
  status: string;
  publicStatusNote: string;
  submittedAt: string;
  updatedAt: string;
  receiptPdfUrl: string | null;
}

export default function TrackRequestPage() {
  const { locale, t } = useLocale();
  const [code, setCode] = useState("");
  const [result, setResult] = useState<TrackResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const lookup = useCallback(
    async (targetCode: string) => {
      const clean = targetCode.trim();
      if (!clean) return;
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
    [t.track.lookupCard.lookupError, t.track.lookupCard.notFound]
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
                  onSubmit={(e) => {
                    e.preventDefault();
                    void lookup(code);
                  }}
                  className="flex flex-col gap-3 sm:flex-row"
                >
                  <div className="relative flex-1">
                    <Search
                      className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ash-stone"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder={t.track.lookupCard.placeholder}
                      aria-label={t.track.lookupCard.inputAria}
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
                </form>

                {error && (
                  <p role="alert" className="mt-5 rounded-2xl border border-crimson/25 bg-crimson-wash px-4 py-3 text-sm text-crimson-deep">
                    {error}
                  </p>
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
              <div className="flex flex-col gap-2 border-t border-chiseled pt-4 text-xs font-semibold">
                <Link href="/give" className="inline-flex items-center gap-1.5 text-umber hover:text-ink">
                  <span>{t.track.guideSidebar.giveLink}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link href="/sacraments" className="inline-flex items-center gap-1.5 text-umber hover:text-ink">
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
