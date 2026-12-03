"use client";

import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n/context";

export default function PublicLoading() {
  const t = useTranslations();

  return (
    <div className="w-full" role="status" aria-live="polite">
      <div className="h-[260px] w-full animate-pulse border-b border-chiseled bg-ink/85 sm:h-[300px]" />
      <div className="mx-auto max-w-7xl space-y-6 px-5 py-14 sm:px-8 sm:py-20">
        <div className="inline-flex items-center gap-2 rounded-full border border-chiseled bg-paper px-3.5 py-1.5 text-xs font-medium text-muted-stone">
          <Spinner className="h-3.5 w-3.5 text-umber" />
          <span>{t.common.loadingPage}</span>
        </div>
        <div className="h-8 w-56 animate-pulse rounded-lg bg-parchment" />
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          <div className="h-56 animate-pulse rounded-2xl border border-chiseled bg-paper" />
          <div className="h-56 animate-pulse rounded-2xl border border-chiseled bg-paper" />
          <div className="h-56 animate-pulse rounded-2xl border border-chiseled bg-paper" />
        </div>
      </div>
    </div>
  );
}
