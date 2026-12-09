import type { Metadata } from "next";
import { LOCALE_META, localizePath, type Locale } from "@/i18n/config";

export const OG_IMAGE_URL = "/images/og-parish.jpg";
export const PARISH_MAPS_URL =
  "https://www.google.com/maps/search/?api=1&query=San%20Pedro%20Bautista%20Parish%2C%20Old%20Moriones%2C%20Ocampo%2C%20Camarines%20Sur%2C%20Philippines";
export const PARISH_FACEBOOK_URL = "https://www.facebook.com/SPBPOldMoriones";

function normalizeOriginUrl(raw: string | undefined): URL | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    return new URL(withScheme);
  } catch {
    return null;
  }
}

export function resolveSiteUrl(): URL {
  return (
    normalizeOriginUrl(process.env.APP_BASE_URL) ??
    normalizeOriginUrl(process.env.VERCEL_PROJECT_PRODUCTION_URL) ??
    normalizeOriginUrl(process.env.VERCEL_URL) ??
    new URL("http://localhost:3000")
  );
}

export function getSiteOrigin(): string {
  return resolveSiteUrl().origin;
}

export interface PublicMetadataOptions {
  path: string;
  title: string;
  description: string;
  locale: Locale;
  siteName: string;
  image?: string;
  imageAlt?: string;
  type?: "website" | "article";
  noindex?: boolean;
  publishedTime?: string;
  modifiedTime?: string;
  authors?: string[];
}

export function buildPublicMetadata({
  path,
  title,
  description,
  locale,
  siteName,
  image,
  imageAlt,
  type = "website",
  noindex = false,
  publishedTime,
  modifiedTime,
  authors,
}: PublicMetadataOptions): Metadata {
  const resolvedImage = image || OG_IMAGE_URL;
  const resolvedAlt = imageAlt || title;
  const localizedPath = localizePath(path, locale);
  const enPath = localizePath(path, "en");
  const tlPath = localizePath(path, "tl");
  const includeHreflang = !noindex && (locale === "en" || locale === "tl");

  return {
    title,
    description,
    alternates: {
      canonical: localizedPath,
      ...(includeHreflang
        ? {
            languages: {
              en: enPath,
              tl: tlPath,
              "x-default": enPath,
            },
          }
        : {}),
    },
    openGraph: {
      type,
      locale: LOCALE_META[locale].ogLocale,
      siteName,
      title,
      description,
      url: localizedPath,
      images: [
        {
          url: resolvedImage,
          width: 1200,
          height: 630,
          alt: resolvedAlt,
        },
      ],
      ...(type === "article" ? { publishedTime, modifiedTime, authors } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [resolvedImage],
    },
    ...(noindex ? { robots: { index: false, follow: false } } : {}),
  };
}

export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function buildParishGraphJsonLd(origin: string): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": ["CatholicChurch", "PlaceOfWorship", "Organization"],
        "@id": `${origin}/#parish`,
        name: "St. Peter Baptist Parish",
        alternateName: "San Pedro Bautista Parish",
        url: origin,
        logo: {
          "@type": "ImageObject",
          url: `${origin}/images/parish-logo.png`,
        },
        image: `${origin}${OG_IMAGE_URL}`,
        foundingDate: "1996-08-30",
        address: {
          "@type": "PostalAddress",
          streetAddress: "Barangay Old Moriones",
          addressLocality: "Ocampo",
          addressRegion: "Camarines Sur",
          postalCode: "4419",
          addressCountry: "PH",
        },
        parentOrganization: {
          "@type": "Organization",
          name: "Roman Catholic Archdiocese of Caceres",
        },
        hasMap: PARISH_MAPS_URL,
        sameAs: [PARISH_FACEBOOK_URL],
      },
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        url: origin,
        name: "St. Peter Baptist Parish",
        alternateName: "San Pedro Bautista Parish",
        inLanguage: ["en", "tl", "bcl"],
        publisher: {
          "@id": `${origin}/#parish`,
        },
      },
    ],
  };
}

export function buildBreadcrumbJsonLd(
  origin: string,
  items: Array<{ name: string; path: string }>,
  locale?: Locale
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: `${origin}${locale ? localizePath(item.path, locale) : item.path}`,
    })),
  };
}
