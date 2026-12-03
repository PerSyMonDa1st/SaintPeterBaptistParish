import { Loader2 } from "lucide-react";
import React from "react";
import { cn } from "@/lib/utils";

export function Spinner({
  className,
  label,
}: {
  className?: string;
  label?: string;
}) {
  return (
    <>
      <Loader2
        className={cn("h-4 w-4 shrink-0 animate-spin", className)}
        aria-hidden="true"
      />
      {label ? <span className="sr-only">{label}</span> : null}
    </>
  );
}

export function SectionLoader({
  label = "Loading...",
  rows = 3,
  className,
}: {
  label?: string;
  rows?: number;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn("space-y-3 py-4", className)}
    >
      <div className="inline-flex items-center gap-2 text-xs font-medium text-muted-stone">
        <Spinner className="h-4 w-4 text-umber" />
        <span>{label}</span>
      </div>
      <div className="space-y-2.5" aria-hidden="true">
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="h-10 animate-pulse rounded-xl bg-limestone/90 border border-parchment/60"
            style={{ opacity: Math.max(0.45, 1 - i * 0.16) }}
          />
        ))}
      </div>
    </div>
  );
}

export function InlineRefreshBadge({
  visible = true,
  label = "Refreshing...",
}: {
  visible?: boolean;
  label?: string;
}) {
  if (!visible) return null;
  return (
    <span
      role="status"
      aria-live="polite"
      className="inline-flex items-center gap-1.5 rounded-full border border-chiseled bg-limestone px-2.5 py-1 text-[11px] font-medium text-muted-stone"
    >
      <Spinner className="h-3 w-3 text-umber" />
      <span>{label}</span>
    </span>
  );
}
