import type { Metadata } from "next";
import { Newsreader, Plus_Jakarta_Sans } from "next/font/google";
import { MotionProvider } from "@/components/motion/motion-provider";
import { NavigationProgressProvider } from "@/components/ui/navigation-progress";
import { ToastProvider } from "@/components/ui/toast";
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

const SITE_TITLE = "San Pedro Bautista Parish | Old Moriones, Ocampo, Camarines Sur";
const SITE_DESCRIPTION =
  "Mass schedules, live Mass, intentions, sacraments, ministries, parish news, and online donations for San Pedro Bautista Parish in Old Moriones, Ocampo, Camarines Sur.";

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  openGraph: {
    type: "website",
    locale: "en_PH",
    siteName: "San Pedro Bautista Parish",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [
      {
        url: "/images/hero-sanctuary.jpg",
        alt: "Sunlit sanctuary interior of San Pedro Bautista Parish",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ["/images/hero-sanctuary.jpg"],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${newsreader.variable} ${plusJakarta.variable}`}>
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
