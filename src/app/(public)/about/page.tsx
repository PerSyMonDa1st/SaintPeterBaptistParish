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
import {
  formatPriestTerm,
  formatStaffDisplayName,
  getStaffInitials,
  sortPriestsByPrecedence,
} from "@/lib/staff-identity";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "About San Pedro Bautista Parish — Old Moriones, Ocampo",
  description:
    "Discover the history, patron saint, pastoral leadership, and Catholic community of San Pedro Bautista Parish in Barangay Old Moriones, Ocampo, Camarines Sur.",
};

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

export default async function AboutPage() {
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

  return (
    <div>
      <PublicPageHero
        eyebrow="Our Parish Story"
        title="About San Pedro Bautista Parish"
        description="Rooted in Franciscan witness at the foot of Mt. Isarog, serving the Catholic faithful of Old Moriones and neighboring barangays in Ocampo, Camarines Sur since 1996."
        image="/images/hero-sanctuary.jpg"
        imageAlt="Interior nave and sanctuary of San Pedro Bautista Parish in Old Moriones"
      />

      <div className="mx-auto max-w-7xl space-y-16 px-5 py-14 sm:px-8 sm:py-20">
        {/* Parish Heritage & Identity Ledger */}
        <InView>
          <section className="grid gap-10 lg:grid-cols-12 lg:items-start">
            <div className="space-y-5 lg:col-span-7">
              <p className="font-serif text-sm italic text-brass-deep">
                Roman Catholic Archdiocese of Caceres
              </p>
              <h2 className="font-serif text-3xl font-normal leading-tight text-ink sm:text-4xl">
                A House of Prayer in Old Moriones, Ocampo
              </h2>
              <p className="text-base leading-relaxed text-ink-secondary">
                Established on August 30, 1996 under the Archdiocese of Caceres, San Pedro Bautista
                Parish gathers families across Barangay Old Moriones and surrounding communities in
                Ocampo, Camarines Sur. Situated near the slopes of Mount Isarog within the Vicariate
                of St. Clare of Assisi, the church welcomes both local households and returning
                parishioners from across the Philippines and abroad.
              </p>
              <p className="text-base leading-relaxed text-muted-stone">
                From Sunday Eucharistic celebrations, baptisms, and marriages to Saturday Caritas
                food tables and homebound communion visits, parish life centers on steady pastoral
                care—supported both at the parish office desk and online without requiring any
                parishioner account.
              </p>

              <div className="grid gap-4 pt-2 sm:grid-cols-2">
                <div className="rounded-2xl border border-chiseled bg-paper p-5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-brass-deep">
                    <Users className="h-4 w-4" aria-hidden="true" />
                    <span>Active Parish Ministries</span>
                  </div>
                  <div className="mt-2 font-serif text-3xl text-ink tabular-nums">
                    {activeMinistryCount > 0 ? activeMinistryCount : "6"}
                  </div>
                  <p className="mt-1 text-xs text-muted-stone">
                    Liturgical, Caritas, youth, and catechetical ministries serving each week.
                  </p>
                </div>

                <div className="rounded-2xl border border-chiseled bg-paper p-5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-brass-deep">
                    <CalendarDays className="h-4 w-4" aria-hidden="true" />
                    <span>Weekly Liturgies</span>
                  </div>
                  <div className="mt-2 font-serif text-3xl text-ink tabular-nums">
                    {activeMassCount > 0 ? activeMassCount : "3+"}
                  </div>
                  <p className="mt-1 text-xs text-muted-stone">
                    Sunday &amp; weekday Masses in Tagalog, English, and bilingual schedules (PHT).
                  </p>
                </div>
              </div>
            </div>

            <aside className="space-y-5 rounded-3xl border border-chiseled bg-travertine p-7 sm:p-8 lg:col-span-5">
              <div className="flex items-center gap-4 border-b border-chiseled pb-5">
                <Image
                  src="/images/archdiocese-of-caceres-logo.png"
                  alt="Coat of arms of the Archdiocese of Caceres"
                  width={44}
                  height={62}
                  className="h-14 w-auto shrink-0"
                />
                <div>
                  <div className="font-serif text-lg font-medium text-ink">
                    Archdiocese of Caceres
                  </div>
                  <div className="text-xs text-muted-stone">
                    Vicariate of St. Clare of Assisi
                  </div>
                </div>
              </div>

              <dl className="space-y-4 text-sm">
                <div>
                  <dt className="text-xs font-semibold text-muted-stone">Patron Saint</dt>
                  <dd className="mt-0.5 font-serif text-base text-ink">
                    San Pedro Bautista (St. Peter Baptist)
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-muted-stone">Feast Day</dt>
                  <dd className="mt-0.5 text-ink">February 6</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-muted-stone">Date Established</dt>
                  <dd className="mt-0.5 text-ink">August 30, 1996</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-muted-stone">Location</dt>
                  <dd className="mt-0.5 text-ink">
                    Barangay Old Moriones, Ocampo, Camarines Sur, 4419, Philippines
                  </dd>
                </div>
              </dl>

              <div className="flex flex-wrap gap-3 border-t border-chiseled pt-5">
                <Link
                  href="/priests"
                  className="inline-flex items-center gap-1.5 rounded-md bg-umber px-4 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
                >
                  <span>Meet Assigned Priests</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link
                  href="/contact"
                  className="inline-flex items-center gap-1.5 rounded-md border border-chiseled bg-paper px-4 py-2.5 text-xs font-semibold text-ink transition-colors hover:border-brass"
                >
                  <MapPin className="h-3.5 w-3.5 text-umber" aria-hidden="true" />
                  <span>Directions &amp; Map</span>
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
                alt="Sanctuary altar and candles prepared for liturgy"
                fill
                sizes="(max-width: 1024px) 100vw, 42vw"
                className="object-cover"
              />
            </div>
            <div className="space-y-4 p-7 sm:p-10 lg:col-span-7">
              <p className="font-serif text-sm italic text-brass-deep">
                Feast Day · February 6
              </p>
              <h2 className="font-serif text-3xl font-normal text-ink">
                Our Patron: San Pedro Bautista
              </h2>
              <p className="text-sm leading-relaxed text-ink-secondary sm:text-base">
                Fray Pedro Bautista y Blázquez, OFM (1542–1597) was a Spanish Franciscan missionary
                who served deeply across Luzon and the Bicol region—preaching, caring for the sick,
                and helping build Christian communities—before giving his life as one of the
                Twenty-Six Martyrs of Nagasaki in 1597.
              </p>
              <p className="text-sm leading-relaxed text-muted-stone sm:text-base">
                His Franciscan simplicity, devotion to the Eucharist, and care for ordinary families
                remain the spiritual anchor of our parish in Old Moriones.
              </p>
            </div>
          </section>
        </InView>

        {/* Current Shepherds Preview */}
        <InView>
          <section className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-chiseled pb-5">
              <div>
                <p className="font-serif text-sm italic text-brass-deep">Pastoral Leadership</p>
                <h2 className="mt-1 font-serif text-3xl font-normal text-ink">
                  Shepherds of the Parish
                </h2>
                <p className="mt-1.5 text-sm text-muted-stone">
                  Priests currently serving San Pedro Bautista Parish, alongside our archival roll of
                  former pastors.
                </p>
              </div>
              <Link
                href="/priests"
                className="inline-flex items-center gap-2 rounded-md border border-chiseled bg-paper px-4 py-2.5 text-xs font-semibold text-umber transition-colors hover:border-brass"
              >
                <span>View Current &amp; Past Assigned Priests</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            {currentPriests.length === 0 ? (
              <div className="rounded-2xl border border-chiseled bg-travertine p-6 text-sm text-muted-stone">
                Clergy profiles are being updated by the parish office. Visit the{" "}
                <Link href="/priests" className="font-semibold text-umber underline">
                  Assigned Priests directory
                </Link>{" "}
                for full pastoral records.
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2">
                {currentPriests.map((priest) => {
                  const displayName = formatStaffDisplayName(
                    priest.fullName,
                    priest.honorific,
                    "PARISH_PRIEST"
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
                          <ClergyRoleBadge clergyRole={priest.clergyRole} />
                          <span className="text-xs text-muted-stone">
                            {formatPriestTerm(priest.termStart, priest.termEnd, "CURRENT")}
                          </span>
                        </div>
                        <h3 className="font-serif text-2xl font-normal text-ink">{displayName}</h3>
                        {priest.bio && (
                          <p className="text-sm leading-relaxed text-muted-stone">{priest.bio}</p>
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
              href="/masses"
              className="group rounded-2xl border border-chiseled bg-paper p-5 transition-colors hover:border-brass"
            >
              <Church className="h-5 w-5 text-umber" aria-hidden="true" />
              <h3 className="mt-3 font-serif text-xl text-ink group-hover:text-umber">
                Mass Schedules
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-stone">
                View weekly Sunday &amp; weekday liturgy times and submit Mass intentions.
              </p>
            </Link>

            <Link
              href="/ministries"
              className="group rounded-2xl border border-chiseled bg-paper p-5 transition-colors hover:border-brass"
            >
              <Users className="h-5 w-5 text-umber" aria-hidden="true" />
              <h3 className="mt-3 font-serif text-xl text-ink group-hover:text-umber">
                Parish Ministries
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-stone">
                Explore choirs, lectors, Caritas volunteers, youth groups, and catechists.
              </p>
            </Link>

            <Link
              href="/contact"
              className="group rounded-2xl border border-chiseled bg-paper p-5 transition-colors hover:border-brass"
            >
              <Compass className="h-5 w-5 text-umber" aria-hidden="true" />
              <h3 className="mt-3 font-serif text-xl text-ink group-hover:text-umber">
                Visit Old Moriones
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-stone">
                See the interactive parish map, directions, and office desk services.
              </p>
            </Link>
          </section>
        </InView>
      </div>
    </div>
  );
}
