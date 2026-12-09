import { and, asc, count, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import {
  MinistriesDirectory,
  type PublicMinistryItem,
} from "@/components/ministries/ministries-directory";
import { getDb } from "@/db";
import { ministries } from "@/db/schema/base-lookup";
import { ministryMemberships } from "@/db/schema/facilities-registry";
import { localizePath } from "@/i18n/config";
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
    path: "/ministries",
    title: t.ministries.metadata.title,
    description: t.ministries.metadata.description,
    locale,
    siteName: t.common.siteName,
    image: "/images/parish-courtyard.jpg",
    imageAlt: t.ministries.hero.imageAlt,
  });
}

export default async function MinistriesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);
  let items: PublicMinistryItem[] = [];

  try {
    const db = getDb();
    const [rows, counts] = await Promise.all([
      db
        .select({
          id: ministries.id,
          name: ministries.name,
          category: ministries.category,
          description: ministries.description,
        })
        .from(ministries)
        .where(eq(ministries.isActive, true))
        .orderBy(asc(ministries.category), asc(ministries.name)),
      db
        .select({
          ministryId: ministryMemberships.ministryId,
          memberCount: count(),
        })
        .from(ministryMemberships)
        .where(and(eq(ministryMemberships.status, "ACTIVE")))
        .groupBy(ministryMemberships.ministryId),
    ]);

    const countMap = new Map(counts.map((c) => [c.ministryId, Number(c.memberCount)]));
    items = rows.map((row) => ({
      ...row,
      memberCount: countMap.get(row.id) ?? 0,
    }));
  } catch {
    // Allow rendering before DB migration
  }

  const breadcrumbJsonLd = buildBreadcrumbJsonLd(
    getSiteOrigin(),
    [
      { name: t.common.nav.home, path: "/" },
      { name: t.ministries.hero.title, path: "/ministries" },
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
        eyebrow={t.ministries.hero.eyebrow}
        title={t.ministries.hero.title}
        description={t.ministries.hero.description}
        image="/images/parish-courtyard.jpg"
        imageAlt={t.ministries.hero.imageAlt}
      />

      <div className="mx-auto max-w-7xl space-y-12 px-5 py-14 sm:px-8 sm:py-20">
        <MinistriesDirectory ministries={items} />

        <div className="flex flex-wrap items-center justify-between gap-6 rounded-2xl border border-chiseled bg-travertine p-7 sm:p-9">
          <div className="max-w-xl space-y-1.5">
            <h2 className="font-serif text-2xl font-normal text-ink">
              {t.ministries.bottomBanner.title}
            </h2>
            <p className="text-sm text-muted-stone">
              {t.ministries.bottomBanner.body}
            </p>
          </div>
          <Link
            href={localizePath("/bulletins", locale)}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-umber px-5 py-3 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
          >
            <span>{t.ministries.bottomBanner.cta}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
