import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarClock, Church, History } from "lucide-react";
import { ClergyRoleBadge } from "@/components/admin/staff-identity-badge";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import { InView } from "@/components/motion-primitives";
import { getDb } from "@/db";
import { parishPriests, type ClergyRole, type PriestAssignmentStatus } from "@/db/schema/priests";
import {
  formatPriestTerm,
  formatStaffDisplayName,
  getStaffInitials,
  sortPriestsByPrecedence,
} from "@/lib/staff-identity";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Assigned Priests — San Pedro Bautista Parish",
  description:
    "Directory of priests currently assigned and historically assigned to San Pedro Bautista Parish in Old Moriones, Ocampo, Camarines Sur.",
};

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

export default async function PriestsPage() {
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

  return (
    <div>
      <PublicPageHero
        eyebrow="Clergy & Pastoral Succession"
        title="Assigned Priests of the Parish"
        description="Honoring the priests currently serving San Pedro Bautista Parish and those who have shepherded Old Moriones, Ocampo since our establishment in 1996."
        image="/images/chapel-evening.jpg"
        imageAlt="Evening candlelight inside the chapel of San Pedro Bautista Parish"
      />

      <div className="mx-auto max-w-7xl space-y-16 px-5 py-14 sm:px-8 sm:py-20">
        {/* Currently Assigned Clergy */}
        <InView>
          <section className="space-y-7">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-chiseled pb-5">
              <div>
                <p className="font-serif text-sm italic text-brass-deep">
                  Present Pastoral Care
                </p>
                <h2 className="mt-1 font-serif text-3xl font-normal text-ink">
                  Currently Assigned Clergy
                </h2>
                <p className="mt-1.5 text-sm text-muted-stone">
                  Priests actively serving the sacramental, liturgical, and pastoral life of the parish.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-olive/25 bg-olive-wash px-3.5 py-1 text-xs font-semibold text-olive">
                <Church className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Archdiocese of Caceres</span>
              </span>
            </div>

            {currentPriests.length === 0 ? (
              <div className="rounded-3xl border border-chiseled bg-travertine p-8 text-sm text-muted-stone">
                No currently assigned priest records have been published yet. Parish staff can add
                current clergy from the Clergy &amp; Priests desk in the Staff Portal.
              </div>
            ) : (
              <div className="grid gap-6 md:grid-cols-2">
                {currentPriests.map((priest) => {
                  const displayName = formatStaffDisplayName(
                    priest.fullName,
                    priest.honorific,
                    "PARISH_PRIEST"
                  );
                  const termLabel = formatPriestTerm(
                    priest.termStart,
                    priest.termEnd,
                    priest.assignmentStatus
                  );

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
                              <ClergyRoleBadge clergyRole={priest.clergyRole} />
                              <span className="inline-flex items-center rounded-full border border-olive/25 bg-olive-wash px-2.5 py-0.5 text-xs font-medium text-olive">
                                Currently Serving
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
                                <span>Ordained {priest.ordinationYear}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        {priest.motto && (
                          <blockquote className="rounded-2xl border border-parchment bg-brass-wash/50 px-4 py-3 font-serif text-sm italic text-umber">
                            “{priest.motto}”
                          </blockquote>
                        )}

                        {priest.bio && (
                          <p className="text-sm leading-relaxed text-ink-secondary">{priest.bio}</p>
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
                  Archival Succession Roll
                </p>
                <h2 className="mt-1 font-serif text-3xl font-normal text-ink">
                  Past Assigned Priests
                </h2>
                <p className="mt-1.5 text-sm text-muted-stone">
                  With gratitude for the pastors, parochial vicars, and administrators who previously
                  served San Pedro Bautista Parish since August 30, 1996.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-chiseled bg-travertine px-3.5 py-1 text-xs font-medium text-muted-stone">
                <History className="h-3.5 w-3.5 text-umber" aria-hidden="true" />
                <span>Est. 1996</span>
              </span>
            </div>

            {pastPriests.length === 0 ? (
              <div className="rounded-3xl border border-chiseled bg-travertine p-7 sm:p-9">
                <h3 className="font-serif text-xl font-normal text-ink">
                  Historical Clergy Roll Being Compiled
                </h3>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-stone">
                  Our parish secretariat is digitizing archival assignment dates from the parish
                  chronicles dating back to our canonical establishment on August 30, 1996. Authorized
                  staff can record past parish priests and parochial vicars via the Clergy &amp;
                  Priests registry in the Staff Portal.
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
                  const termLabel = formatPriestTerm(
                    priest.termStart,
                    priest.termEnd,
                    priest.assignmentStatus
                  );

                  return (
                    <li
                      key={priest.id}
                      className="grid gap-4 rounded-2xl border border-chiseled bg-paper p-6 shadow-xs sm:grid-cols-12 sm:items-center"
                    >
                      <div className="sm:col-span-3">
                        <div className="text-xs font-semibold text-brass-deep">Term of Service</div>
                        <div className="mt-1 font-serif text-lg text-ink tabular-nums">
                          {termLabel}
                        </div>
                        {priest.ordinationYear && (
                          <div className="mt-0.5 text-xs text-muted-stone">
                            Ordained {priest.ordinationYear}
                          </div>
                        )}
                      </div>

                      <div className="flex items-start gap-4 sm:col-span-9">
                        {priest.portraitUrl ? (
                          <img
                            src={priest.portraitUrl}
                            alt={displayName}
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
                            <ClergyRoleBadge clergyRole={priest.clergyRole} />
                          </div>
                          {priest.motto && (
                            <p className="font-serif text-xs italic text-umber">“{priest.motto}”</p>
                          )}
                          {priest.bio && (
                            <p className="text-sm leading-relaxed text-muted-stone">{priest.bio}</p>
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
                Plan a Sacrament or Visit the Parish Office
              </h2>
              <p className="text-sm text-muted-stone">
                Request a baptism, wedding, Mass intention, or view our parish story and location in
                Old Moriones, Ocampo.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/about"
                className="inline-flex items-center gap-1.5 rounded-md border border-chiseled bg-paper px-4 py-2.5 text-xs font-semibold text-ink transition-colors hover:border-brass"
              >
                <span>About the Parish</span>
              </Link>
              <Link
                href="/contact"
                className="inline-flex items-center gap-1.5 rounded-md bg-umber px-5 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
              >
                <span>Location &amp; Contact</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </section>
        </InView>
      </div>
    </div>
  );
}
