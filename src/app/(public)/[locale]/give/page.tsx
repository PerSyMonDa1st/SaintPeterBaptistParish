import { ArrowRight, Plus, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { GiveWorkspace } from "@/components/giving/give-workspace";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/motion-primitives";
import { getDb } from "@/db";
import { localizePath } from "@/i18n/config";
import { getRouteI18n } from "@/i18n/server";
import { getPublicFundsWithProgress, type PublicFundsResponse } from "@/lib/finance/public-funds";
import {
  buildBreadcrumbJsonLd,
  buildPublicMetadata,
  getSiteOrigin,
  serializeJsonLd,
} from "@/lib/seo";

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);
  return buildPublicMetadata({
    path: "/give",
    title: t.give.metadata.title,
    description: t.give.metadata.description,
    locale,
    siteName: t.common.siteName,
    image: "/images/parish-courtyard.jpg",
    imageAlt: t.give.hero.imageAlt,
  });
}

export default async function GivePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);

  let initialFundsData: PublicFundsResponse | null = null;
  try {
    initialFundsData = await getPublicFundsWithProgress(getDb());
  } catch {
    initialFundsData = null;
  }

  const sidebar = (
    <>
      <aside className="space-y-5 rounded-3xl border border-chiseled bg-travertine p-6 sm:p-8">
        <div className="flex items-center gap-2.5 text-xs font-semibold text-olive">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          <span>{t.give.sidebar.badge}</span>
        </div>
        <h2 className="font-serif text-2xl font-normal leading-snug text-ink">
          {t.give.sidebar.title}
        </h2>
        <p className="text-sm leading-relaxed text-muted-stone">{t.give.sidebar.body}</p>
        <ul className="space-y-3 border-t border-chiseled pt-5 text-xs leading-relaxed text-ink-secondary">
          <li>
            {t.give.sidebar.bullet1Prefix}
            <span className="font-semibold text-umber">{t.give.sidebar.bullet1Qr}</span>
            {t.give.sidebar.bullet1Middle2}
            <span className="font-semibold text-umber">{t.give.sidebar.bullet1Code}</span>
            {t.give.sidebar.bullet1Suffix}
          </li>
          <li>{t.give.sidebar.bullet2}</li>
          <li>
            {t.give.sidebar.bullet3Prefix}
            <span className="font-semibold text-umber">{t.give.sidebar.bullet3Code}</span>
            {t.give.sidebar.bullet3Suffix}
          </li>
        </ul>
        <Link
          href={localizePath("/track", locale)}
          className="inline-flex items-center gap-1.5 py-1.5 text-xs font-semibold text-umber underline decoration-brass underline-offset-4 transition-colors hover:text-ink"
        >
          <span>{t.give.sidebar.trackLink}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </aside>

      <div className="rounded-3xl border border-chiseled bg-paper p-6 sm:p-7">
        <p className="font-serif text-sm italic text-brass-deep">{t.give.faqTitle}</p>
        <Accordion defaultValue="or-codes" className="mt-3 divide-y divide-parchment">
          {t.give.faqs.map((item) => (
            <AccordionItem key={item.id} value={item.id}>
              <AccordionTrigger className="py-3.5 text-left transition-colors hover:text-umber">
                <span className="pr-4 text-sm font-semibold text-ink">{item.question}</span>
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-chiseled bg-limestone text-umber transition-transform duration-300 group-data-[expanded]:rotate-45 group-data-[expanded]:border-umber group-data-[expanded]:bg-umber group-data-[expanded]:text-walnut-ink">
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </AccordionTrigger>
              <AccordionContent>
                <p className="pb-4 pr-4 text-xs leading-relaxed text-muted-stone">
                  {item.answer}
                </p>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </>
  );

  const breadcrumbJsonLd = buildBreadcrumbJsonLd(
    getSiteOrigin(),
    [
      { name: t.common.nav.home, path: "/" },
      { name: t.give.hero.title, path: "/give" },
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
        eyebrow={t.give.hero.eyebrow}
        title={t.give.hero.title}
        description={t.give.hero.description}
        image="/images/parish-courtyard.jpg"
        imageAlt={t.give.hero.imageAlt}
      />

      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20">
        <GiveWorkspace initialData={initialFundsData} sidebar={sidebar} />
      </div>
    </div>
  );
}
