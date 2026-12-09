import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { DocumentShell } from "@/components/layout/document-shell";
import { ParishEmblem } from "@/components/layout/parish-emblem";
import { PublicHeader } from "@/components/layout/public-header";
import { ScrollProgress } from "@/components/motion-primitives";
import { getDictionary } from "@/i18n";
import {
  DEFAULT_LOCALE,
  isValidLocale,
  LOCALES,
  LOCALE_META,
  localizePath,
} from "@/i18n/config";
import { LocaleProvider } from "@/i18n/context";
import { getRouteI18n } from "@/i18n/server";
import {
  buildParishGraphJsonLd,
  getSiteOrigin,
  OG_IMAGE_URL,
  PARISH_FACEBOOK_URL,
  resolveSiteUrl,
  serializeJsonLd,
} from "@/lib/seo";

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  const locale = isValidLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  const t = getDictionary(locale);
  const meta = LOCALE_META[locale];

  const googleVerification = process.env.GOOGLE_SITE_VERIFICATION?.trim();
  const bingVerification = process.env.BING_SITE_VERIFICATION?.trim();
  const verification: Metadata["verification"] =
    googleVerification || bingVerification
      ? {
          ...(googleVerification ? { google: googleVerification } : {}),
          ...(bingVerification ? { other: { "msvalidate.01": bingVerification } } : {}),
        }
      : undefined;

  return {
    metadataBase: resolveSiteUrl(),
    title: t.common.metadata.title,
    description: t.common.metadata.description,
    ...(verification ? { verification } : {}),
    openGraph: {
      type: "website",
      locale: meta.ogLocale,
      siteName: t.common.siteName,
      title: t.common.metadata.title,
      description: t.common.metadata.description,
      images: [
        {
          url: OG_IMAGE_URL,
          width: 1200,
          height: 630,
          alt: t.common.metadata.ogImageAlt,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: t.common.metadata.title,
      description: t.common.metadata.description,
      images: [OG_IMAGE_URL],
    },
  };
}

export default async function PublicLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const { locale, t } = getRouteI18n(rawLocale);
  const parishGraphJsonLd = buildParishGraphJsonLd(getSiteOrigin());

  return (
    <DocumentShell lang={locale}>
      <LocaleProvider initialLocale={locale}>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(parishGraphJsonLd) }}
        />
        <div className="flex min-h-screen flex-col bg-limestone text-ink">
          <ScrollProgress />
          <PublicHeader />

          <main className="w-full flex-1">{children}</main>

          <footer className="border-t border-walnut-edge bg-ink text-walnut-body">
            <div className="mx-auto max-w-7xl px-5 pb-12 pt-16 sm:px-8 sm:pt-20">
              <div className="grid gap-12 border-b border-walnut-edge pb-14 lg:grid-cols-12">
                <div className="space-y-5 lg:col-span-5">
                  <div className="flex items-center gap-3 text-walnut-ink">
                    <ParishEmblem className="h-11 w-11 shrink-0" />
                    <span className="font-serif text-2xl font-normal tracking-[-0.02em]">
                      {t.common.siteName}
                    </span>
                  </div>
                  <p className="max-w-sm text-sm leading-relaxed text-walnut-body/85">
                    {t.common.footer.tagline}
                  </p>
                  <div className="flex items-center gap-3.5 pt-1">
                    <Image
                      src="/images/archdiocese-of-caceres-logo.png"
                      alt={t.common.footer.archdioceseLogoAlt}
                      width={36}
                      height={50}
                      className="h-12 w-auto shrink-0"
                    />
                    <div className="border-l border-walnut-edge pl-3.5">
                      <div className="font-serif text-base font-normal text-walnut-ink">
                        {t.common.footer.archdiocese}
                      </div>
                      <div className="mt-0.5 text-xs text-walnut-muted">
                        {t.common.footer.locationTime}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid gap-8 sm:grid-cols-3 lg:col-span-7">
                  <div className="space-y-3.5">
                    <p className="font-serif text-base font-medium text-walnut-ink">
                      {t.common.footer.columns.worshipCommunity}
                    </p>
                    <ul className="space-y-1 text-sm text-walnut-body">
                      <li>
                        <Link href={localizePath("/about", locale)} className="inline-block py-1 transition-colors hover:text-walnut-ink">
                          {t.common.footer.links.about}
                        </Link>
                      </li>
                      <li>
                        <Link href={localizePath("/priests", locale)} className="inline-block py-1 transition-colors hover:text-walnut-ink">
                          {t.common.footer.links.priests}
                        </Link>
                      </li>
                      <li>
                        <Link href={localizePath("/live", locale)} className="inline-block py-1 transition-colors hover:text-walnut-ink">
                          {t.common.footer.links.live}
                        </Link>
                      </li>
                      <li>
                        <Link href={localizePath("/masses", locale)} className="inline-block py-1 transition-colors hover:text-walnut-ink">
                          {t.common.footer.links.masses}
                        </Link>
                      </li>
                      <li>
                        <Link href={localizePath("/ministries", locale)} className="inline-block py-1 transition-colors hover:text-walnut-ink">
                          {t.common.footer.links.ministries}
                        </Link>
                      </li>
                      <li>
                        <Link href={localizePath("/bulletins", locale)} className="inline-block py-1 transition-colors hover:text-walnut-ink">
                          {t.common.footer.links.bulletins}
                        </Link>
                      </li>
                    </ul>
                  </div>

                  <div className="space-y-3.5">
                    <p className="font-serif text-base font-medium text-walnut-ink">
                      {t.common.footer.columns.givingSacraments}
                    </p>
                    <ul className="space-y-1 text-sm text-walnut-body">
                      <li>
                        <Link href={localizePath("/give", locale)} className="inline-block py-1 transition-colors hover:text-walnut-ink">
                          {t.common.footer.links.give}
                        </Link>
                      </li>
                      <li>
                        <Link href={localizePath("/sacraments", locale)} className="inline-block py-1 transition-colors hover:text-walnut-ink">
                          {t.common.footer.links.sacraments}
                        </Link>
                      </li>
                      <li>
                        <Link href={localizePath("/sacraments", locale)} className="inline-block py-1 transition-colors hover:text-walnut-ink">
                          {t.common.footer.links.certificates}
                        </Link>
                      </li>
                    </ul>
                  </div>

                  <div className="space-y-3.5">
                    <p className="font-serif text-base font-medium text-walnut-ink">
                      {t.common.footer.columns.parishOffice}
                    </p>
                    <ul className="space-y-1 text-sm text-walnut-body">
                      <li>
                        <Link href={localizePath("/track", locale)} className="inline-block py-1 transition-colors hover:text-walnut-ink">
                          {t.common.footer.links.track}
                        </Link>
                      </li>
                      <li>
                        <Link href={localizePath("/facilities", locale)} className="inline-block py-1 transition-colors hover:text-walnut-ink">
                          {t.common.footer.links.facilities}
                        </Link>
                      </li>
                      <li>
                        <Link href={localizePath("/contact", locale)} className="inline-block py-1 transition-colors hover:text-walnut-ink">
                          {t.common.footer.links.contact}
                        </Link>
                      </li>
                      <li>
                        <Link href={localizePath("/privacy", locale)} className="inline-block py-1 transition-colors hover:text-walnut-ink">
                          {t.common.footer.links.privacy}
                        </Link>
                      </li>
                      <li>
                        <a
                          href={PARISH_FACEBOOK_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block py-1 transition-colors hover:text-walnut-ink"
                        >
                          {t.common.footer.links.facebook}
                        </a>
                      </li>
                      <li>
                        <Link href="/admin" prefetch={false} className="inline-block py-1 transition-colors hover:text-walnut-ink">
                          {t.common.footer.links.staffPortal}
                        </Link>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-7 text-xs text-walnut-dim">
                <span>{t.common.siteName}</span>
                <span>{t.common.footer.noSignupNote}</span>
              </div>
            </div>
          </footer>
        </div>
      </LocaleProvider>
    </DocumentShell>
  );
}
