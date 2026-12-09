import { asc, desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import {
  LiveClient,
  type LivestreamCacheData,
  type LiveStreamSession,
} from "@/components/live/live-client";
import { getDb } from "@/db";
import { livestreamSessions } from "@/db/schema/masses";
import { getRouteI18n } from "@/i18n/server";
import {
  buildBreadcrumbJsonLd,
  buildPublicMetadata,
  getSiteOrigin,
  OG_IMAGE_URL,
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
    path: "/live",
    title: t.live.metadata.title,
    description: t.live.metadata.description,
    locale,
    siteName: t.common.siteName,
    image: "/images/liturgy-altar.jpg",
    imageAlt: t.live.hero.imageAlt,
  });
}

function serializeSession(row: {
  id: string;
  title: string;
  platform: string;
  embedUrl: string;
  scheduledStartAt: Date;
  status: string;
  celebrantName: string | null;
}): LiveStreamSession {
  return {
    id: row.id,
    title: row.title,
    platform: row.platform,
    embedUrl: row.embedUrl,
    scheduledStartAt: row.scheduledStartAt.toISOString(),
    status: row.status,
    celebrantName: row.celebrantName,
  };
}

export default async function LiveStreamHubPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);
  const origin = getSiteOrigin();
  const initialData: LivestreamCacheData = {
    liveNow: null,
    scheduled: [],
    archived: [],
  };

  try {
    const db = getDb();
    const [liveRows, scheduledRows, archivedRows] = await Promise.all([
      db
        .select()
        .from(livestreamSessions)
        .where(eq(livestreamSessions.status, "LIVE"))
        .orderBy(desc(livestreamSessions.scheduledStartAt))
        .limit(1),
      db
        .select()
        .from(livestreamSessions)
        .where(eq(livestreamSessions.status, "SCHEDULED"))
        .orderBy(asc(livestreamSessions.scheduledStartAt))
        .limit(5),
      db
        .select()
        .from(livestreamSessions)
        .where(eq(livestreamSessions.status, "ARCHIVED"))
        .orderBy(desc(livestreamSessions.scheduledStartAt))
        .limit(20),
    ]);

    initialData.liveNow = liveRows[0] ? serializeSession(liveRows[0]) : null;
    initialData.scheduled = scheduledRows.map(serializeSession);
    initialData.archived = archivedRows.map(serializeSession);
  } catch {
    // Gracefully fall back to client fetch if DB is unavailable
  }

  const breadcrumbJsonLd = buildBreadcrumbJsonLd(
    origin,
    [
      { name: t.common.nav.home, path: "/" },
      { name: t.live.hero.title, path: "/live" },
    ],
    locale
  );

  const activeBroadcast = initialData.liveNow ?? initialData.scheduled[0] ?? null;
  const videoJsonLd = activeBroadcast
    ? {
        "@context": "https://schema.org",
        "@type": "VideoObject",
        name: activeBroadcast.title,
        description: t.live.metadata.description,
        thumbnailUrl: [`${origin}${OG_IMAGE_URL}`],
        uploadDate: activeBroadcast.scheduledStartAt,
        embedUrl: activeBroadcast.embedUrl,
        publisher: { "@id": `${origin}/#parish` },
        publication: {
          "@type": "BroadcastEvent",
          isLiveBroadcast: Boolean(initialData.liveNow),
          startDate: activeBroadcast.scheduledStartAt,
        },
      }
    : null;

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      {videoJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(videoJsonLd) }}
        />
      )}
      <LiveClient initialData={initialData} />
    </>
  );
}
