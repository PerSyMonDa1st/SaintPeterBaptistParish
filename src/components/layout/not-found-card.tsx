"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, CalendarClock, Home } from "lucide-react";
import { ParishEmblem } from "@/components/layout/parish-emblem";
import { getDictionary } from "@/i18n";
import { localizePath, stripLocalePrefix, type Locale } from "@/i18n/config";

export function NotFoundCard({
  fullViewport = false,
  localeOverride,
}: {
  fullViewport?: boolean;
  localeOverride?: Locale;
}) {
  const pathname = usePathname();
  const locale = localeOverride ?? stripLocalePrefix(pathname || "/").locale ?? "en";
  const t = getDictionary(locale);

  return (
    <div
      className={
        fullViewport
          ? "flex min-h-screen items-center justify-center bg-limestone px-5 py-20 text-ink sm:px-8"
          : "flex min-h-[70vh] items-center justify-center bg-limestone px-5 py-20 text-ink sm:px-8"
      }
    >
      <div className="w-full max-w-xl rounded-3xl border border-chiseled bg-paper p-8 text-center shadow-xs sm:p-12">
        <div className="mx-auto flex w-fit items-center justify-center rounded-full border border-chiseled bg-travertine p-3">
          <ParishEmblem className="h-12 w-12" />
        </div>
        <p className="mt-5 font-serif text-sm italic text-brass-deep">
          {t.common.notFound.eyebrow}
        </p>
        <h1 className="mt-2 font-serif text-3xl font-normal leading-tight text-ink sm:text-4xl">
          {t.common.notFound.title}
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-stone sm:text-base">
          {t.common.notFound.description}
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            href={localizePath("/", locale)}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-umber px-5 py-3 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover sm:text-sm"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>{t.common.notFound.homeCta}</span>
          </Link>
          <Link
            href={localizePath("/masses", locale)}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-md border border-chiseled bg-limestone px-5 py-3 text-xs font-semibold text-ink transition-colors hover:border-brass sm:text-sm"
          >
            <CalendarClock className="h-4 w-4 text-umber" aria-hidden="true" />
            <span>{t.common.notFound.massesCta}</span>
          </Link>
          <Link
            href={localizePath("/contact", locale)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap px-3 py-2 text-xs font-semibold text-umber underline decoration-brass underline-offset-4 hover:text-ink sm:text-sm"
          >
            <span>{t.common.notFound.contactCta}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
