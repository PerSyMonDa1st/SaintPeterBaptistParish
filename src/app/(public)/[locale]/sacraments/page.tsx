import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { SacramentsClient } from "@/components/sacraments/sacraments-client";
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
    path: "/sacraments",
    title: t.sacraments.metadata.title,
    description: t.sacraments.metadata.description,
    locale,
    siteName: t.common.siteName,
    imageAlt: t.sacraments.hero.imageAlt,
  });
}

export default async function PublicSacramentsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);
  const guide = t.sacraments.preparationGuide;
  const breadcrumbJsonLd = buildBreadcrumbJsonLd(
    getSiteOrigin(),
    [
      { name: t.common.nav.home, path: "/" },
      { name: t.sacraments.hero.title, path: "/sacraments" },
    ],
    locale
  );

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <SacramentsClient />

      <section className="border-t border-chiseled bg-travertine/55">
        <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-chiseled pb-6">
            <div className="max-w-3xl">
              <p className="font-serif text-sm italic text-brass-deep">{guide.eyebrow}</p>
              <h2 className="mt-1.5 font-serif text-3xl font-normal text-ink sm:text-4xl">
                {guide.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-stone sm:text-base">
                {guide.subtitle}
              </p>
            </div>
            <Link
              href={localizePath("/privacy", locale)}
              className="inline-flex items-center gap-1.5 py-1.5 text-xs font-semibold text-umber underline decoration-brass underline-offset-4 hover:text-ink"
            >
              <span>{guide.privacyCta}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {guide.cards.map((card) => (
              <article
                key={card.title}
                className="flex flex-col justify-between rounded-3xl border border-chiseled bg-paper p-6 shadow-xs sm:p-8"
              >
                <div>
                  <h3 className="font-serif text-2xl font-normal text-ink">{card.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-stone">{card.summary}</p>
                  <ul className="mt-5 space-y-2.5 border-t border-parchment pt-4 text-xs leading-relaxed text-ink-secondary sm:text-sm">
                    {card.bullets.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-olive"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
