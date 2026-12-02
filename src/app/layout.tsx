import type { Metadata } from "next";
import { Newsreader, Plus_Jakarta_Sans } from "next/font/google";
import { MotionProvider } from "@/components/motion/motion-provider";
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

export const metadata: Metadata = {
  title: "San Pedro Bautista Parish | Old Moriones, Ocampo, Camarines Sur",
  description:
    "Mass schedules, live Mass, intentions, sacraments, ministries, parish news, and online donations for San Pedro Bautista Parish in Old Moriones, Ocampo, Camarines Sur.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${newsreader.variable} ${plusJakarta.variable}`}>
      <body className="min-h-screen bg-limestone font-sans text-ink antialiased selection:bg-umber/15 selection:text-ink">
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
