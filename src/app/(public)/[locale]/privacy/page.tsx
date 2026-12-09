import { ArrowRight, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import { InView } from "@/components/motion-primitives";
import { localizePath } from "@/i18n/config";
import { getRouteI18n } from "@/i18n/server";
import {
  buildBreadcrumbJsonLd,
  buildPublicMetadata,
  getSiteOrigin,
  serializeJsonLd,
} from "@/lib/seo";

export const revalidate = 3600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);
  return buildPublicMetadata({
    path: "/privacy",
    title: t.privacy.metadata.title,
    description: t.privacy.metadata.description,
    locale,
    siteName: t.common.siteName,
    image: "/images/chapel-evening.jpg",
    imageAlt: t.privacy.hero.imageAlt,
  });
}

export default async function PrivacyPolicyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);
  const breadcrumbJsonLd = buildBreadcrumbJsonLd(
    getSiteOrigin(),
    [
      { name: t.common.nav.home, path: "/" },
      { name: t.privacy.hero.title, path: "/privacy" },
    ],
    locale
  );

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <PublicPageHero
        eyebrow={t.privacy.hero.eyebrow}
        title={t.privacy.hero.title}
        description={t.privacy.hero.description}
        image="/images/chapel-evening.jpg"
        imageAlt={t.privacy.hero.imageAlt}
      />

      <div className="mx-auto max-w-4xl space-y-8 px-5 py-14 sm:px-8 sm:py-20">
        <InView className="space-y-6">
          {t.privacy.sections.map((section) => (
            <section
              key={section.title}
              className="rounded-3xl border border-chiseled bg-paper p-6 shadow-xs sm:p-8"
            >
              <h2 className="font-serif text-2xl font-normal text-ink">{section.title}</h2>
              <p className="mt-3 text-sm leading-relaxed text-ink-secondary sm:text-base">
                {section.body}
              </p>
            </section>
          ))}
        </InView>

        <InView>
          <aside className="flex flex-wrap items-center justify-between gap-6 rounded-3xl border border-chiseled bg-travertine p-7 sm:p-8">
            <div className="max-w-xl space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-olive">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>{t.privacy.contactCard.eyebrow}</span>
              </div>
              <h2 className="font-serif text-2xl font-normal text-ink">
                {t.privacy.contactCard.title}
              </h2>
              <p className="text-sm leading-relaxed text-muted-stone">
                {t.privacy.contactCard.body}
              </p>
            </div>
            <Link
              href={localizePath("/contact", locale)}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-umber px-5 py-3 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
            >
              <span>{t.privacy.contactCard.cta}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </aside>
        </InView>
      </div>
    </div>
  );
}
