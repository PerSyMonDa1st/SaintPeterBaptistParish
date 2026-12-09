import { Newsreader, Plus_Jakarta_Sans } from "next/font/google";
import { MotionProvider } from "@/components/motion/motion-provider";
import { NavigationProgressProvider } from "@/components/ui/navigation-progress";
import { ToastProvider } from "@/components/ui/toast";
import "@/app/globals.css";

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

export function DocumentShell({
  lang,
  children,
}: {
  lang: string;
  children: React.ReactNode;
}) {
  return (
    <html lang={lang} className={`${newsreader.variable} ${plusJakarta.variable}`}>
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
