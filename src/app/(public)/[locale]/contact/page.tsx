import {
  ArrowRight,
  Building2,
  Clock,
  Compass,
  ExternalLink,
  HeartHandshake,
  MapPin,
  Navigation,
  Play,
  Search,
} from "lucide-react";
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
  PARISH_FACEBOOK_URL,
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
    path: "/contact",
    title: t.contact.metadata.title,
    description: t.contact.metadata.description,
    locale,
    siteName: t.common.siteName,
    image: "/images/parish-courtyard.jpg",
    imageAlt: t.contact.hero.imageAlt,
  });
}

const GOOGLE_MAPS_QUERY =
  "San Pedro Bautista Parish, Old Moriones, Ocampo, Camarines Sur, Philippines";
const GOOGLE_MAPS_EMBED_URL = `https://maps.google.com/maps?q=${encodeURIComponent(
  GOOGLE_MAPS_QUERY
)}&t=&z=16&ie=UTF8&iwloc=&output=embed`;
const GOOGLE_MAPS_VIEW_URL = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
  GOOGLE_MAPS_QUERY
)}`;
const GOOGLE_MAPS_DIRECTIONS_URL = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
  GOOGLE_MAPS_QUERY
)}`;

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);

  const officeLinks = [
    {
      href: localizePath("/live", locale),
      icon: Play,
      ...t.contact.servicesSection.links.live,
    },
    {
      href: localizePath("/facilities", locale),
      icon: Building2,
      ...t.contact.servicesSection.links.facilities,
    },
    {
      href: localizePath("/track", locale),
      icon: Search,
      ...t.contact.servicesSection.links.track,
    },
    {
      href: localizePath("/give", locale),
      icon: HeartHandshake,
      ...t.contact.servicesSection.links.give,
    },
  ] as const;

  const origin = getSiteOrigin();
  const contactPageJsonLd = {
    "@context": "https://schema.org",
    "@type": "ContactPage",
    name: t.contact.metadata.title,
    description: t.contact.metadata.description,
    url: `${origin}${localizePath("/contact", locale)}`,
    mainEntity: { "@id": `${origin}/#parish` },
  };
  const breadcrumbJsonLd = buildBreadcrumbJsonLd(
    origin,
    [
      { name: t.common.nav.home, path: "/" },
      { name: t.contact.hero.title, path: "/contact" },
    ],
    locale
  );

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(contactPageJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <PublicPageHero
        eyebrow={t.contact.hero.eyebrow}
        title={t.contact.hero.title}
        description={t.contact.hero.description}
        image="/images/parish-courtyard.jpg"
        imageAlt={t.contact.hero.imageAlt}
      />

      <div className="mx-auto max-w-7xl space-y-14 px-5 py-14 sm:px-8 sm:py-20">
        {/* Location Map & Address Spread */}
        <InView>
          <section className="grid gap-8 lg:grid-cols-12 lg:items-stretch">
            <aside className="flex flex-col justify-between space-y-6 rounded-3xl border border-chiseled bg-travertine p-7 sm:p-8 lg:col-span-5">
              <div className="space-y-6">
                <div>
                  <p className="font-serif text-sm italic text-brass-deep">
                    {t.contact.locationCard.eyebrow}
                  </p>
                  <h2 className="mt-1.5 font-serif text-3xl font-normal text-ink">
                    {t.contact.locationCard.title}
                  </h2>
                  <p className="mt-1 text-xs text-muted-stone">
                    {t.contact.locationCard.subtitle}
                  </p>
                </div>

                <div className="space-y-4 border-t border-chiseled pt-5 text-sm text-ink-secondary">
                  <div className="flex items-start gap-3">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-umber" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-ink">
                        {t.contact.locationCard.addressLabel}
                      </div>
                      <p className="mt-0.5 text-muted-stone">
                        {t.contact.locationCard.addressValue}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <Compass className="mt-0.5 h-4 w-4 shrink-0 text-umber" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-ink">
                        {t.contact.locationCard.landmarksLabel}
                      </div>
                      <p className="mt-0.5 leading-relaxed text-muted-stone">
                        {t.contact.locationCard.landmarksValue}
                      </p>
                      <p className="mt-1 font-mono text-xs text-muted-stone">
                        {t.contact.locationCard.coordinatesLabel}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-umber" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-ink">
                        {t.contact.locationCard.officeServicesLabel}
                      </div>
                      <p className="mt-0.5 leading-relaxed text-muted-stone">
                        {t.contact.locationCard.officeServicesValue}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-3 border-t border-chiseled pt-5">
                <div className="flex flex-wrap gap-2.5">
                  <a
                    href={GOOGLE_MAPS_DIRECTIONS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md bg-umber px-4 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
                  >
                    <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.contact.locationCard.getDirections}</span>
                    <ExternalLink className="h-3 w-3 opacity-80" aria-hidden="true" />
                  </a>
                  <a
                    href={GOOGLE_MAPS_VIEW_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md border border-chiseled bg-paper px-4 py-2.5 text-xs font-semibold text-ink transition-colors hover:border-brass"
                  >
                    <span>{t.contact.locationCard.openMaps}</span>
                    <ExternalLink className="h-3 w-3 text-muted-stone" aria-hidden="true" />
                  </a>
                  <a
                    href={PARISH_FACEBOOK_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md border border-chiseled bg-paper px-4 py-2.5 text-xs font-semibold text-ink transition-colors hover:border-brass"
                  >
                    <span>{t.contact.locationCard.facebookCta}</span>
                    <ExternalLink className="h-3 w-3 text-muted-stone" aria-hidden="true" />
                  </a>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs">
                  <Link href={localizePath("/about", locale)} className="inline-flex items-center py-1.5 font-semibold text-umber hover:underline">
                    {t.contact.locationCard.quickLinks.about}
                  </Link>
                  <span className="text-muted-stone" aria-hidden="true">·</span>
                  <Link href={localizePath("/priests", locale)} className="inline-flex items-center py-1.5 font-semibold text-umber hover:underline">
                    {t.contact.locationCard.quickLinks.priests}
                  </Link>
                  <span className="text-muted-stone" aria-hidden="true">·</span>
                  <Link href={localizePath("/masses", locale)} className="inline-flex items-center py-1.5 font-semibold text-umber hover:underline">
                    {t.contact.locationCard.quickLinks.masses}
                  </Link>
                  <span className="text-muted-stone" aria-hidden="true">·</span>
                  <Link href={localizePath("/sacraments", locale)} className="inline-flex items-center py-1.5 font-semibold text-umber hover:underline">
                    {t.contact.locationCard.quickLinks.sacraments}
                  </Link>
                </div>
              </div>
            </aside>

            <div className="flex flex-col overflow-hidden rounded-3xl border border-chiseled bg-paper shadow-xs lg:col-span-7">
              <div className="flex items-center justify-between gap-3 border-b border-parchment px-6 py-4">
                <div>
                  <div className="text-xs font-semibold text-brass-deep">
                    {t.contact.map.eyebrow}
                  </div>
                  <div className="font-serif text-lg text-ink">
                    {t.contact.map.location}
                  </div>
                </div>
                <span className="rounded-full border border-chiseled bg-travertine px-3 py-1 text-xs font-medium text-muted-stone">
                  {t.contact.map.provinceBadge}
                </span>
              </div>
              <div className="relative min-h-[340px] flex-1 bg-travertine">
                <iframe
                  title={t.contact.map.iframeTitle}
                  src={GOOGLE_MAPS_EMBED_URL}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  className="h-full min-h-[340px] w-full border-0"
                />
              </div>
            </div>
          </section>
        </InView>

        {/* Online Services Grid */}
        <InView>
          <section className="space-y-5">
            <div>
              <p className="font-serif text-sm italic text-brass-deep">
                {t.contact.servicesSection.eyebrow}
              </p>
              <h2 className="mt-1 font-serif text-2xl font-normal text-ink sm:text-3xl">
                {t.contact.servicesSection.title}
              </h2>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {officeLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="group flex flex-col justify-between rounded-2xl border border-chiseled bg-paper p-6 shadow-xs transition-colors hover:border-brass"
                  >
                    <div>
                      <span className="inline-flex items-center gap-2 text-xs font-semibold text-brass-deep">
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{item.label}</span>
                      </span>
                      <h3 className="mt-3 font-serif text-2xl font-normal text-ink transition-colors group-hover:text-umber">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-muted-stone">
                        {item.description}
                      </p>
                    </div>
                    <div className="mt-6 inline-flex items-center gap-1.5 border-t border-parchment pt-4 text-xs font-semibold text-umber">
                      <span>{item.cta}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        </InView>
      </div>
    </div>
  );
}
