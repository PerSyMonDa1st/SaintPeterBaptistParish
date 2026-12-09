import { asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { MassesClient, type MassScheduleRow } from "@/components/masses/masses-client";
import { getDb } from "@/db";
import { massSchedules } from "@/db/schema/masses";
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
    path: "/masses",
    title: t.masses.metadata.title,
    description: t.masses.metadata.description,
    locale,
    siteName: t.common.siteName,
    image: "/images/liturgy-altar.jpg",
    imageAlt: t.masses.hero.imageAlt,
  });
}

export default async function PublicMassesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);
  const origin = getSiteOrigin();
  let initialSchedules: MassScheduleRow[] = [];

  try {
    const rows = await getDb()
      .select({
        id: massSchedules.id,
        title: massSchedules.title,
        dayOfWeek: massSchedules.dayOfWeek,
        specialDate: massSchedules.specialDate,
        startTimePht: massSchedules.startTimePht,
        language: massSchedules.language,
      })
      .from(massSchedules)
      .where(eq(massSchedules.isActive, true))
      .orderBy(asc(massSchedules.dayOfWeek), asc(massSchedules.startTimePht));

    initialSchedules = rows;
  } catch {
    // Allow graceful fallback if DB is unreachable
  }

  const breadcrumbJsonLd = buildBreadcrumbJsonLd(
    origin,
    [
      { name: t.common.nav.home, path: "/" },
      { name: t.masses.hero.title, path: "/masses" },
    ],
    locale
  );

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <MassesClient initialSchedules={initialSchedules} />
    </>
  );
}
