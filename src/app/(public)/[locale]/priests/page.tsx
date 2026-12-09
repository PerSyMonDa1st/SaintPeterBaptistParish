import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarClock, Church, History } from "lucide-react";
import { ClergyRoleBadge } from "@/components/admin/staff-identity-badge";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import { InView } from "@/components/motion-primitives";
import { getDb } from "@/db";
import { parishPriests, type ClergyRole, type PriestAssignmentStatus } from "@/db/schema/priests";
import { localizePath } from "@/i18n/config";
import { localizePriestBio, localizePriestTermStart } from "@/i18n/content-overlays";
import { interpolate } from "@/i18n/format";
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
    path: "/priests",
    title: t.priests.metadata.title,
    description: t.priests.metadata.description,
    locale,
    siteName: t.common.siteName,
    image: "/images/chapel-evening.jpg",
    imageAlt: t.priests.hero.imageAlt,
  });
}

interface PublicPriestRecord {
  id: string;
  honorific: string;
  fullName: string;
  clergyRole: ClergyRole;
  assignmentStatus: PriestAssignmentStatus;
  termStart: string;
  termEnd: string | null;
  ordinationYear: number | null;
  portraitUrl: string | null;
  bio: string | null;
  motto: string | null;
  sortOrder: number;
}

export default async function PriestsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);
  const clergyRoleLabels = t.common.clergyRoles as Record<string, string>;
  let currentPriests: PublicPriestRecord[] = [];
  let pastPriests: PublicPriestRecord[] = [];

  try {
    const rows = await getDb().select().from(parishPriests);
    currentPriests = sortPriestsByPrecedence(
      rows.filter((r) => r.assignmentStatus === "CURRENT")
    );
    pastPriests = sortPriestsByPrecedence(
      rows.filter((r) => r.assignmentStatus === "PAST")
    );
  } catch {
    // Allow page to render cleanly before DB migrations are applied
  }

  const origin = getSiteOrigin();
  const breadcrumbJsonLd = buildBreadcrumbJsonLd(
    origin,
    [
      { name: t.common.nav.home, path: "/" },
      { name: t.priests.hero.title, path: "/priests" },
    ],
    locale
  );

  const allPriestsForSchema = [...currentPriests, ...pastPriests];
  const clergyItemListJsonLd =
    allPriestsForSchema.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: t.priests.hero.title,
          itemListElement: allPriestsForSchema.map((priest, index) => {
            const displayName = formatStaffDisplayName(
              priest.fullName,
              priest.honorific,
              "PARISH_PRIEST"
            );
            const localizedBio = localizePriestBio(priest.bio, locale);
            return {
              "@type": "ListItem",
              position: index + 1,
              item: {
                "@type": "Person",
                name: displayName,
                jobTitle: clergyRoleLabels[priest.clergyRole] ?? priest.clergyRole,
                worksFor: { "@id": `${origin}/#parish` },
                ...(localizedBio ? { description: localizedBio } : {}),
                ...(priest.portraitUrl
                  ? {
                      image: /^https?:\/\//i.test(priest.portraitUrl)
                        ? priest.portraitUrl
                        : `${origin}${priest.portraitUrl}`,
                    }
                  : {}),
              },
            };
          }),
        }
      : null;

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      {clergyItemListJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(clergyItemListJsonLd) }}
        />
      )}
      <PublicPageHero
        eyebrow={t.priests.hero.eyebrow}
        title={t.priests.hero.title}
        description={t.priests.hero.description}
        image="/images/chapel-evening.jpg"
        imageAlt={t.priests.hero.imageAlt}
      />

      <div className="mx-auto max-w-7xl space-y-16 px-5 py-14 sm:px-8 sm:py-20">
        {/* Currently Assigned Clergy */}
        <InView>
          <section className="space-y-7">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-chiseled pb-5">
              <div>
                <p className="font-serif text-sm italic text-brass-deep">
                  {t.priests.current.eyebrow}
                </p>
                <h2 className="mt-1 font-serif text-3xl font-normal text-ink">
                  {t.priests.current.title}
                </h2>
                <p className="mt-1.5 text-sm text-muted-stone">
                  {t.priests.current.subtitle}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-olive/25 bg-olive-wash px-3.5 py-1 text-xs font-semibold text-olive">
                <Church className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.priests.current.archdioceseBadge}</span>
              </span>
            </div>

            {currentPriests.length === 0 ? (
              <div className="rounded-3xl border border-chiseled bg-travertine p-8 text-sm text-muted-stone">
                {t.priests.current.empty}
              </div>
            ) : (
              <div className="grid gap-6 md:grid-cols-2">
                {currentPriests.map((priest) => {
                  const displayName = formatStaffDisplayName(
                    priest.fullName,
                    priest.honorific,
                    "PARISH_PRIEST"
                  );
                  const termLabel = /^current assignment$/i.test(priest.termStart.trim())
                    ? localizePriestTermStart(priest.termStart, locale)
                    : formatPriestTerm(
                        priest.termStart,
                        priest.termEnd,
                        priest.assignmentStatus,
                        t.priests.presentLabel
                      );
                  const localizedBio = localizePriestBio(priest.bio, locale);

                  return (
                    <article
                      key={priest.id}
                      className="flex flex-col justify-between rounded-3xl border border-chiseled border-l-4 border-l-brass bg-paper p-7 shadow-xs sm:p-8"
                    >
                      <div className="space-y-5">
                        <div className="flex flex-wrap items-start gap-4">
                          {priest.portraitUrl ? (
                            <img
                              src={priest.portraitUrl}
                              alt={displayName}
                              width={80}
                              height={80}
                              loading="lazy"
                              decoding="async"
                              className="h-20 w-20 shrink-0 rounded-full border border-chiseled object-cover shadow-xs"
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              className="inline-flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-umber font-serif text-2xl font-medium text-walnut-ink ring-2 ring-brass/60"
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
                              <span className="inline-flex items-center rounded-full border border-olive/25 bg-olive-wash px-2.5 py-0.5 text-xs font-medium text-olive">
                                {t.priests.current.currentlyServingBadge}
                              </span>
                            </div>
                            <h3 className="font-serif text-2xl font-normal text-ink sm:text-3xl">
                              {displayName}
                            </h3>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-stone">
                              <span className="inline-flex items-center gap-1.5">
                                <CalendarClock className="h-3.5 w-3.5 text-brass-deep" aria-hidden="true" />
                                <span>{termLabel}</span>
                              </span>
                              {priest.ordinationYear && (
                                <span>
                                  {interpolate(t.priests.current.ordainedLabel, {
                                    year: priest.ordinationYear,
                                  })}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {priest.motto && (
                          <blockquote className="rounded-2xl border border-parchment bg-brass-wash/50 px-4 py-3 font-serif text-sm italic text-umber">
                            “{priest.motto}”
                          </blockquote>
                        )}

                        {localizedBio && (
                          <p className="text-sm leading-relaxed text-ink-secondary">{localizedBio}</p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </InView>

        {/* Past Assigned Priests */}
        <InView>
          <section className="space-y-7">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-chiseled pb-5">
              <div>
                <p className="font-serif text-sm italic text-brass-deep">
                  {t.priests.past.eyebrow}
                </p>
                <h2 className="mt-1 font-serif text-3xl font-normal text-ink">
                  {t.priests.past.title}
                </h2>
                <p className="mt-1.5 text-sm text-muted-stone">
                  {t.priests.past.subtitle}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-chiseled bg-travertine px-3.5 py-1 text-xs font-medium text-muted-stone">
                <History className="h-3.5 w-3.5 text-umber" aria-hidden="true" />
                <span>{t.priests.past.establishedBadge}</span>
              </span>
            </div>

            {pastPriests.length === 0 ? (
              <div className="rounded-3xl border border-chiseled bg-travertine p-7 sm:p-9">
                <h3 className="font-serif text-xl font-normal text-ink">
                  {t.priests.past.emptyTitle}
                </h3>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-stone">
                  {t.priests.past.emptyBody}
                </p>
              </div>
            ) : (
              <ol className="space-y-4">
                {pastPriests.map((priest) => {
                  const displayName = formatStaffDisplayName(
                    priest.fullName,
                    priest.honorific,
                    "PARISH_PRIEST"
                  );
                  const termLabel = /^current assignment$/i.test(priest.termStart.trim())
                    ? localizePriestTermStart(priest.termStart, locale)
                    : formatPriestTerm(
                        priest.termStart,
                        priest.termEnd,
                        priest.assignmentStatus,
                        t.priests.presentLabel
                      );
                  const localizedBio = localizePriestBio(priest.bio, locale);

                  return (
                    <li
                      key={priest.id}
                      className="grid gap-4 rounded-2xl border border-chiseled bg-paper p-6 shadow-xs sm:grid-cols-12 sm:items-center"
                    >
                      <div className="sm:col-span-3">
                        <div className="text-xs font-semibold text-brass-deep">
                          {t.priests.past.termOfServiceLabel}
                        </div>
                        <div className="mt-1 font-serif text-lg text-ink tabular-nums">
                          {termLabel}
                        </div>
                        {priest.ordinationYear && (
                          <div className="mt-0.5 text-xs text-muted-stone">
                            {interpolate(t.priests.current.ordainedLabel, {
                              year: priest.ordinationYear,
                            })}
                          </div>
                        )}
                      </div>

                      <div className="flex items-start gap-4 sm:col-span-9">
                        {priest.portraitUrl ? (
                          <img
                            src={priest.portraitUrl}
                            alt={displayName}
                            width={56}
                            height={56}
                            loading="lazy"
                            decoding="async"
                            className="h-14 w-14 shrink-0 rounded-full border border-chiseled object-cover"
                          />
                        ) : (
                          <span
                            aria-hidden="true"
                            className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-chiseled bg-travertine font-serif text-base font-medium text-umber"
                          >
                            {getStaffInitials(displayName)}
                          </span>
                        )}

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-serif text-2xl font-normal text-ink">
                              {displayName}
                            </h3>
                            <ClergyRoleBadge
                              clergyRole={priest.clergyRole}
                              label={clergyRoleLabels[priest.clergyRole]}
                            />
                          </div>
                          {priest.motto && (
                            <p className="font-serif text-xs italic text-umber">“{priest.motto}”</p>
                          )}
                          {localizedBio && (
                            <p className="text-sm leading-relaxed text-muted-stone">{localizedBio}</p>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </InView>

        {/* Bottom Navigation */}
        <InView>
          <section className="flex flex-wrap items-center justify-between gap-6 rounded-3xl border border-chiseled bg-travertine p-7 sm:p-9">
            <div className="max-w-xl space-y-1.5">
              <h2 className="font-serif text-2xl font-normal text-ink">
                {t.priests.bottomCta.title}
              </h2>
              <p className="text-sm text-muted-stone">
                {t.priests.bottomCta.body}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href={localizePath("/about", locale)}
                className="inline-flex items-center gap-1.5 rounded-md border border-chiseled bg-paper px-4 py-2.5 text-xs font-semibold text-ink transition-colors hover:border-brass"
              >
                <span>{t.priests.bottomCta.aboutLink}</span>
              </Link>
              <Link
                href={localizePath("/contact", locale)}
                className="inline-flex items-center gap-1.5 rounded-md bg-umber px-5 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
              >
                <span>{t.priests.bottomCta.contactLink}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </section>
        </InView>
      </div>
    </div>
  );
}
