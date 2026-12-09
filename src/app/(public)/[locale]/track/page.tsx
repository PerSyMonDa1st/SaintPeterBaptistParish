import type { Metadata } from "next";
import { TrackClient } from "@/components/track/track-client";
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
    path: "/track",
    title: t.track.metadata.title,
    description: t.track.metadata.description,
    locale,
    siteName: t.common.siteName,
    image: "/images/chapel-evening.jpg",
    imageAlt: t.track.hero.imageAlt,
  });
}

export default async function TrackRequestPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);
  const breadcrumbJsonLd = buildBreadcrumbJsonLd(
    getSiteOrigin(),
    [
      { name: t.common.nav.home, path: "/" },
      { name: t.track.hero.title, path: "/track" },
    ],
    locale
  );

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <TrackClient />
    </>
  );
}
