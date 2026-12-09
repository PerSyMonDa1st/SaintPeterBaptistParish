import { and, asc, eq, gte } from "drizzle-orm";
import type { Metadata } from "next";
import {
  FacilitiesClient,
  type FacilitiesCacheData,
} from "@/components/facilities/facilities-client";
import { getDb } from "@/db";
import { facilities } from "@/db/schema/base-lookup";
import { parishEvents } from "@/db/schema/facilities-registry";
import { getRouteI18n } from "@/i18n/server";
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
    path: "/facilities",
    title: t.facilities.metadata.title,
    description: t.facilities.metadata.description,
    locale,
    siteName: t.common.siteName,
    image: "/images/parish-courtyard.jpg",
    imageAlt: t.facilities.hero.imageAlt,
  });
}

export default async function PublicFacilitiesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);
  const origin = getSiteOrigin();
  const initialData: FacilitiesCacheData = {
    facilities: [],
    events: [],
  };

  try {
    const db = getDb();
    const [facRows, eventRows] = await Promise.all([
      db
        .select({
          id: facilities.id,
          name: facilities.name,
          capacity: facilities.capacity,
        })
        .from(facilities)
        .where(and(eq(facilities.isActive, true), eq(facilities.isPublicBookable, true)))
        .orderBy(asc(facilities.name)),
      db
        .select({
          id: parishEvents.id,
          title: parishEvents.title,
          description: parishEvents.description,
          startsAt: parishEvents.startsAt,
          endsAt: parishEvents.endsAt,
        })
        .from(parishEvents)
        .where(and(eq(parishEvents.isPublic, true), gte(parishEvents.endsAt, new Date())))
        .orderBy(asc(parishEvents.startsAt))
        .limit(50),
    ]);

    initialData.facilities = facRows;
    initialData.events = eventRows.map((ev) => ({
      id: ev.id,
      title: ev.title,
      description: ev.description,
      startsAt: ev.startsAt.toISOString(),
      endsAt: ev.endsAt.toISOString(),
    }));
  } catch {
    // Gracefully fall back if DB is unavailable
  }

  const breadcrumbJsonLd = buildBreadcrumbJsonLd(
    origin,
    [
      { name: t.common.nav.home, path: "/" },
      { name: t.facilities.hero.title, path: "/facilities" },
    ],
    locale
  );

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <FacilitiesClient initialData={initialData} />
    </>
  );
}
