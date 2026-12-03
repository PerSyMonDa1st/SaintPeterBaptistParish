import type { Metadata } from "next";
import { Newsreader, Plus_Jakarta_Sans } from "next/font/google";
import { headers } from "next/headers";
import { MotionProvider } from "@/components/motion/motion-provider";
import { NavigationProgressProvider } from "@/components/ui/navigation-progress";
import { ToastProvider } from "@/components/ui/toast";
import { DEFAULT_LOCALE, LOCALE_META, getDictionary } from "@/i18n";
import { getServerLocale } from "@/i18n/server";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
  variable: "--font-serif",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

function resolveMetadataBase(): URL {
  const raw = process.env.APP_BASE_URL?.trim();
  if (raw) {
    try {
      return new URL(raw);
    } catch {
      // Fall back to localhost when APP_BASE_URL is invalid
    }
  }
  return new URL("http://localhost:3000");
}

async function resolvePublicOrAdminLocale() {
  let pathname = "";
  try {
    pathname = (await headers()).get("x-pathname") ?? "";
  } catch {
    pathname = "";
  }
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
  if (isAdmin) {
    return DEFAULT_LOCALE;
  }
  return getServerLocale();
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await resolvePublicOrAdminLocale();
  const t = getDictionary(locale);
  const meta = LOCALE_META[locale];

  return {
    metadataBase: resolveMetadataBase(),
    title: t.common.metadata.title,
    description: t.common.metadata.description,
    openGraph: {
      type: "website",
      locale: meta.ogLocale,
      siteName: t.common.siteName,
      title: t.common.metadata.title,
      description: t.common.metadata.description,
      images: [
        {
          url: "/images/hero-sanctuary.jpg",
          alt: t.common.metadata.ogImageAlt,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: t.common.metadata.title,
      description: t.common.metadata.description,
      images: ["/images/hero-sanctuary.jpg"],
    },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const htmlLang = await resolvePublicOrAdminLocale();

  return (
    <html lang={htmlLang} className={`${newsreader.variable} ${plusJakarta.variable}`}>
      <body className="min-h-screen bg-limestone font-sans text-ink antialiased selection:bg-umber/15 selection:text-ink">
        <MotionProvider>
          <NavigationProgressProvider>
            <ToastProvider>{children}</ToastProvider>
          </NavigationProgressProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
