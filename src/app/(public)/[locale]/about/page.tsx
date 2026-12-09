import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CalendarDays, Church, Compass, MapPin, Users } from "lucide-react";
import { eq, count } from "drizzle-orm";
import { ClergyRoleBadge } from "@/components/admin/staff-identity-badge";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import { InView } from "@/components/motion-primitives";
import { getDb } from "@/db";
import { ministries } from "@/db/schema/base-lookup";
import { massSchedules } from "@/db/schema/masses";
import { parishPriests, type ClergyRole } from "@/db/schema/priests";
import { localizePath } from "@/i18n/config";
import { localizePriestBio, localizePriestTermStart } from "@/i18n/content-overlays";
import { getRouteI18n } from "@/i18n/server";
import {
  buildBreadcrumbJsonLd,
  buildPublicMetadata,
  getSiteOrigin,
  serializeJsonLd,
} from "@/lib/seo";
import {
  formatPriestTerm,
  formatStaffDisplayName,
  getStaffInitials,
  sortPriestsByPrecedence,
} from "@/lib/staff-identity";

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);
  return buildPublicMetadata({
    path: "/about",
    title: t.about.metadata.title,
    description: t.about.metadata.description,
    locale,
    siteName: t.common.siteName,
    imageAlt: t.about.hero.imageAlt,
  });
}

interface AboutPriestPreview {
  id: string;
  honorific: string;
  fullName: string;
  clergyRole: ClergyRole;
  termStart: string;
  termEnd: string | null;
  portraitUrl: string | null;
  bio: string | null;
}

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);
  const clergyRoleLabels = t.common.clergyRoles as Record<string, string>;
  let currentPriests: AboutPriestPreview[] = [];
  let activeMinistryCount = 0;
  let activeMassCount = 0;

  try {
    const db = getDb();
    const [priestRows, minCountRows, massCountRows] = await Promise.all([
      db
        .select({
          id: parishPriests.id,
          honorific: parishPriests.honorific,
          fullName: parishPriests.fullName,
          clergyRole: parishPriests.clergyRole,
          termStart: parishPriests.termStart,
          termEnd: parishPriests.termEnd,
          portraitUrl: parishPriests.portraitUrl,
          bio: parishPriests.bio,
          sortOrder: parishPriests.sortOrder,
        })
        .from(parishPriests)
        .where(eq(parishPriests.assignmentStatus, "CURRENT")),
      db
        .select({ value: count() })
        .from(ministries)
        .where(eq(ministries.isActive, true)),
      db
        .select({ value: count() })
        .from(massSchedules)
        .where(eq(massSchedules.isActive, true)),
    ]);

    currentPriests = sortPriestsByPrecedence(priestRows).slice(0, 4);
    activeMinistryCount = Number(minCountRows[0]?.value ?? 0);
    activeMassCount = Number(massCountRows[0]?.value ?? 0);
  } catch {
    // Allow rendering cleanly before DB migrations are applied
  }

  const origin = getSiteOrigin();
  const aboutPageJsonLd = {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    name: t.about.metadata.title,
    description: t.about.metadata.description,
    url: `${origin}${localizePath("/about", locale)}`,
    mainEntity: { "@id": `${origin}/#parish` },
  };
  const breadcrumbJsonLd = buildBreadcrumbJsonLd(
    origin,
    [
      { name: t.common.nav.home, path: "/" },
      { name: t.about.hero.title, path: "/about" },
    ],
    locale
  );

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(aboutPageJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <PublicPageHero
        eyebrow={t.about.hero.eyebrow}
        title={t.about.hero.title}
        description={t.about.hero.description}
        image="/images/hero-sanctuary.jpg"
        imageAlt={t.about.hero.imageAlt}
      />

      <div className="mx-auto max-w-7xl space-y-16 px-5 py-14 sm:px-8 sm:py-20">
        {/* Parish Heritage & Identity Ledger */}
        <InView>
          <section className="grid gap-10 lg:grid-cols-12 lg:items-start">
            <div className="space-y-5 lg:col-span-7">
              <p className="font-serif text-sm italic text-brass-deep">
                {t.about.heritage.eyebrow}
              </p>
              <h2 className="font-serif text-3xl font-normal leading-tight text-ink sm:text-4xl">
                {t.about.heritage.title}
              </h2>
              <p className="text-base leading-relaxed text-ink-secondary">
                {t.about.heritage.paragraph1}
              </p>
              <p className="text-base leading-relaxed text-muted-stone">
                {t.about.heritage.paragraph2}
              </p>

              <div className="grid gap-4 pt-2 sm:grid-cols-2">
                <div className="rounded-2xl border border-chiseled bg-paper p-5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-brass-deep">
                    <Users className="h-4 w-4" aria-hidden="true" />
                    <span>{t.about.heritage.activeMinistriesTitle}</span>
                  </div>
                  <div className="mt-2 font-serif text-3xl text-ink tabular-nums">
                    {activeMinistryCount > 0 ? activeMinistryCount : "6"}
                  </div>
                  <p className="mt-1 text-xs text-muted-stone">
                    {t.about.heritage.activeMinistriesNote}
                  </p>
                </div>

                <div className="rounded-2xl border border-chiseled bg-paper p-5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-brass-deep">
                    <CalendarDays className="h-4 w-4" aria-hidden="true" />
                    <span>{t.about.heritage.weeklyLiturgiesTitle}</span>
                  </div>
                  <div className="mt-2 font-serif text-3xl text-ink tabular-nums">
                    {activeMassCount > 0 ? activeMassCount : "3+"}
                  </div>
                  <p className="mt-1 text-xs text-muted-stone">
                    {t.about.heritage.weeklyLiturgiesNote}
                  </p>
                </div>
              </div>
            </div>

            <aside className="space-y-5 rounded-3xl border border-chiseled bg-travertine p-7 sm:p-8 lg:col-span-5">
              <div className="flex items-center gap-4 border-b border-chiseled pb-5">
                <Image
                  src="/images/archdiocese-of-caceres-logo.png"
                  alt={t.about.facts.archdioceseLogoAlt}
                  width={44}
                  height={62}
                  className="h-14 w-auto shrink-0"
                />
                <div>
                  <div className="font-serif text-lg font-medium text-ink">
                    {t.about.facts.archdiocese}
                  </div>
                  <div className="text-xs text-muted-stone">
                    {t.about.facts.vicariate}
                  </div>
                </div>
              </div>

              <dl className="space-y-4 text-sm">
                <div>
                  <dt className="text-xs font-semibold text-muted-stone">
                    {t.about.facts.patronLabel}
                  </dt>
                  <dd className="mt-0.5 font-serif text-base text-ink">
                    {t.about.facts.patronValue}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-muted-stone">
                    {t.about.facts.feastDayLabel}
                  </dt>
                  <dd className="mt-0.5 text-ink">{t.about.facts.feastDayValue}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-muted-stone">
                    {t.about.facts.establishedLabel}
                  </dt>
                  <dd className="mt-0.5 text-ink">{t.about.facts.establishedValue}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-muted-stone">
                    {t.about.facts.locationLabel}
                  </dt>
                  <dd className="mt-0.5 text-ink">
                    {t.about.facts.locationValue}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-wrap gap-3 border-t border-chiseled pt-5">
                <Link
                  href={localizePath("/priests", locale)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-umber px-4 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
                >
                  <span>{t.about.facts.meetPriestsCta}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link
                  href={localizePath("/contact", locale)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-chiseled bg-paper px-4 py-2.5 text-xs font-semibold text-ink transition-colors hover:border-brass"
                >
                  <MapPin className="h-3.5 w-3.5 text-umber" aria-hidden="true" />
                  <span>{t.about.facts.directionsCta}</span>
                </Link>
              </div>
            </aside>
          </section>
        </InView>

        {/* Patron Saint Spread */}
        <InView>
          <section className="grid overflow-hidden rounded-3xl border border-chiseled bg-paper lg:grid-cols-12">
            <div className="relative min-h-[260px] lg:col-span-5">
              <Image
                src="/images/liturgy-altar.jpg"
                alt={t.about.patron.imageAlt}
                fill
                sizes="(max-width: 1024px) 100vw, 42vw"
                className="object-cover"
              />
            </div>
            <div className="space-y-4 p-7 sm:p-10 lg:col-span-7">
              <p className="font-serif text-sm italic text-brass-deep">
                {t.about.patron.eyebrow}
              </p>
              <h2 className="font-serif text-3xl font-normal text-ink">
                {t.about.patron.title}
              </h2>
              <p className="text-sm leading-relaxed text-ink-secondary sm:text-base">
                {t.about.patron.paragraph1}
              </p>
              <p className="text-sm leading-relaxed text-muted-stone sm:text-base">
                {t.about.patron.paragraph2}
              </p>
            </div>
          </section>
        </InView>

        {/* Current Shepherds Preview */}
        <InView>
          <section className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-chiseled pb-5">
              <div>
                <p className="font-serif text-sm italic text-brass-deep">
                  {t.about.shepherds.eyebrow}
                </p>
                <h2 className="mt-1 font-serif text-3xl font-normal text-ink">
                  {t.about.shepherds.title}
                </h2>
                <p className="mt-1.5 text-sm text-muted-stone">
                  {t.about.shepherds.subtitle}
                </p>
              </div>
              <Link
                href={localizePath("/priests", locale)}
                className="inline-flex items-center gap-2 rounded-md border border-chiseled bg-paper px-4 py-2.5 text-xs font-semibold text-umber transition-colors hover:border-brass"
              >
                <span>{t.about.shepherds.viewAllCta}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            {currentPriests.length === 0 ? (
              <div className="rounded-2xl border border-chiseled bg-travertine p-6 text-sm text-muted-stone">
                {t.about.shepherds.emptyPrefix}
                <Link href={localizePath("/priests", locale)} className="font-semibold text-umber underline">
                  {t.about.shepherds.emptyLink}
                </Link>
                {t.about.shepherds.emptySuffix}
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2">
                {currentPriests.map((priest) => {
                  const displayName = formatStaffDisplayName(
                    priest.fullName,
                    priest.honorific,
                    "PARISH_PRIEST"
                  );
                  const localizedBio = localizePriestBio(priest.bio, locale);
                  const termLabel = /^current assignment$/i.test(priest.termStart.trim())
                    ? localizePriestTermStart(priest.termStart, locale)
                    : formatPriestTerm(
                        priest.termStart,
                        priest.termEnd,
                        "CURRENT",
                        t.priests.presentLabel
                      );
                  return (
                    <article
                      key={priest.id}
                      className="flex items-start gap-4 rounded-2xl border border-chiseled border-l-4 border-l-brass bg-paper p-6 shadow-xs"
                    >
                      {priest.portraitUrl ? (
                        <img
                          src={priest.portraitUrl}
                          alt={displayName}
                          width={64}
                          height={64}
                          loading="lazy"
                          decoding="async"
                          className="h-16 w-16 shrink-0 rounded-full border border-chiseled object-cover"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="inline-flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-umber font-serif text-lg font-medium text-walnut-ink ring-2 ring-brass/50"
                        >
                          {getStaffInitials(displayName)}
                        </span>
                      )}

                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <ClergyRoleBadge
                            clergyRole={priest.clergyRole}
                            label={clergyRoleLabels[priest.clergyRole]}
                          />
                          <span className="text-xs text-muted-stone">{termLabel}</span>
                        </div>
                        <h3 className="font-serif text-2xl font-normal text-ink">{displayName}</h3>
                        {localizedBio && (
                          <p className="text-sm leading-relaxed text-muted-stone">{localizedBio}</p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </InView>

        {/* Quick Navigation CTA */}
        <InView>
          <section className="grid gap-4 rounded-3xl border border-chiseled bg-travertine p-7 sm:grid-cols-3 sm:p-9">
            <Link
              href={localizePath("/masses", locale)}
              className="group rounded-2xl border border-chiseled bg-paper p-5 transition-colors hover:border-brass"
            >
              <Church className="h-5 w-5 text-umber" aria-hidden="true" />
              <h3 className="mt-3 font-serif text-xl text-ink group-hover:text-umber">
                {t.about.quickNav.massesTitle}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-stone">
                {t.about.quickNav.massesBody}
              </p>
            </Link>

            <Link
              href={localizePath("/ministries", locale)}
              className="group rounded-2xl border border-chiseled bg-paper p-5 transition-colors hover:border-brass"
            >
              <Users className="h-5 w-5 text-umber" aria-hidden="true" />
              <h3 className="mt-3 font-serif text-xl text-ink group-hover:text-umber">
                {t.about.quickNav.ministriesTitle}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-stone">
                {t.about.quickNav.ministriesBody}
              </p>
            </Link>

            <Link
              href={localizePath("/contact", locale)}
              className="group rounded-2xl border border-chiseled bg-paper p-5 transition-colors hover:border-brass"
            >
              <Compass className="h-5 w-5 text-umber" aria-hidden="true" />
              <h3 className="mt-3 font-serif text-xl text-ink group-hover:text-umber">
                {t.about.quickNav.visitTitle}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-stone">
                {t.about.quickNav.visitBody}
              </p>
            </Link>
          </section>
        </InView>
      </div>
    </div>
  );
}
