import { ArrowRight, QrCode } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ParishEmblem } from "@/components/layout/parish-emblem";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import { InView } from "@/components/motion-primitives";
import { Card, StatusBadge } from "@/components/ui/card";
import { localizePath } from "@/i18n/config";
import { localizeFundName } from "@/i18n/content-overlays";
import { formatStatusLabel } from "@/i18n/format";
import { getRouteI18n } from "@/i18n/server";
import { buildPublicMetadata } from "@/lib/seo";
import { lookupVerificationToken } from "@/lib/verify-lookup";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; token: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);
  return buildPublicMetadata({
    path: "/verify",
    title: t.verify.metadata.title,
    description: t.verify.metadata.description,
    locale,
    siteName: t.common.siteName,
    image: "/images/chapel-evening.jpg",
    imageAlt: t.verify.hero.imageAlt,
    noindex: true,
  });
}

export default async function VerifyDocumentPage({
  params,
}: {
  params: Promise<{ locale: string; token: string }>;
}) {
  const { locale: rawLocale, token } = await params;
  const { locale, t } = getRouteI18n(rawLocale);
  const documentTypeLabels = t.verify.card.documentTypes as Record<string, string>;
  const summaryLabels = t.verify.card.summaryLabels as Record<string, string>;
  const sacramentLabels = t.common.sacraments as Record<string, string>;

  let result: Awaited<ReturnType<typeof lookupVerificationToken>> | null = null;
  let error: string | null = null;

  try {
    result = await lookupVerificationToken(decodeURIComponent(token));
    if (!result) error = t.verify.card.notFoundError;
  } catch (err) {
    if (
      err instanceof Error &&
      err.message === "Verification token is invalid or unrecognized"
    ) {
      error = t.verify.card.invalidTokenError;
    } else {
      error = err instanceof Error ? err.message : t.verify.card.invalidTokenError;
    }
  }

  return (
    <div>
      <PublicPageHero
        eyebrow={t.verify.hero.eyebrow}
        title={t.verify.hero.title}
        description={t.verify.hero.description}
        image="/images/chapel-evening.jpg"
        imageAlt={t.verify.hero.imageAlt}
      />

      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
          <InView className="lg:col-span-8">
            <Card
              eyebrow={t.verify.card.eyebrow}
              title={t.verify.card.title}
              subtitle={t.verify.card.subtitle}
              action={<ParishEmblem className="h-8 w-8 text-umber" />}
            >
              {error || !result ? (
                <div className="rounded-2xl border border-crimson/25 bg-crimson-wash p-5 text-sm text-crimson-deep">
                  {error ?? t.verify.card.fallbackError}
                </div>
              ) : (
                <dl className="divide-y divide-parchment text-sm">
                  <div className="flex items-center justify-between py-4">
                    <dt className="font-medium text-muted-stone">{t.verify.card.statusLabel}</dt>
                    <dd>
                      <StatusBadge
                        status={result.status}
                        label={formatStatusLabel(result.status, locale)}
                      />
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-4">
                    <dt className="font-medium text-muted-stone">
                      {t.verify.card.documentTypeLabel}
                    </dt>
                    <dd className="font-semibold text-ink">
                      {documentTypeLabels[result.documentType] ??
                        result.documentType.replace(/_/g, " ")}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-4">
                    <dt className="font-medium text-muted-stone">
                      {t.verify.card.documentNumberLabel}
                    </dt>
                    <dd className="tabular-nums font-semibold tracking-wide text-ink">
                      {result.documentNumber}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-4">
                    <dt className="font-medium text-muted-stone">
                      {t.verify.card.issuedPhtLabel}
                    </dt>
                    <dd className="tabular-nums text-ink">{result.issuedAtPht}</dd>
                  </div>
                  {result.statusChangedAtPht && (
                    <div className="flex items-center justify-between py-4 text-crimson-deep">
                      <dt className="font-medium">{t.verify.card.statusChangedPhtLabel}</dt>
                      <dd className="tabular-nums font-medium">{result.statusChangedAtPht}</dd>
                    </div>
                  )}
                  {Object.entries(result.summary).map(([k, v]) => {
                    let displayValue = String(v);
                    if (k === "sacramentType" && typeof v === "string") {
                      displayValue = sacramentLabels[v.toUpperCase()] ?? v;
                    } else if (k === "fundName" && typeof v === "string") {
                      displayValue = localizeFundName(v, locale);
                    }
                    return (
                      <div key={k} className="flex items-center justify-between py-4">
                        <dt className="font-medium capitalize text-muted-stone">
                          {summaryLabels[k] ?? k.replace(/([A-Z])/g, " $1")}
                        </dt>
                        <dd className="tabular-nums text-right text-ink">{displayValue}</dd>
                      </div>
                    );
                  })}
                </dl>
              )}
            </Card>
          </InView>

          <InView className="lg:col-span-4">
            <aside className="space-y-4 rounded-3xl border border-chiseled bg-travertine p-6 sm:p-8">
              <div className="flex items-center gap-2 text-xs font-semibold text-olive">
                <QrCode className="h-4 w-4" aria-hidden="true" />
                <span>{t.verify.sidebar.badge}</span>
              </div>
              <h2 className="font-serif text-2xl font-normal text-ink">
                {t.verify.sidebar.title}
              </h2>
              <p className="text-xs leading-relaxed text-muted-stone">
                {t.verify.sidebar.body}
              </p>
              <Link
                href={localizePath("/track", locale)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-umber underline decoration-brass underline-offset-4 hover:text-ink"
              >
                <span>{t.verify.sidebar.trackLink}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </aside>
          </InView>
        </div>
      </div>
    </div>
  );
}
