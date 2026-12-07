import React from "react";
import { cn } from "@/lib/utils";

export function Card({
  eyebrow,
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-3xl border border-chiseled bg-paper p-6 shadow-xs sm:p-8",
        className
      )}
    >
      {(eyebrow || title || subtitle || action) && (
        <header className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-parchment pb-5">
          <div className="min-w-0 flex-1">
            {eyebrow && (
              <p className="mb-1 font-serif text-sm italic text-brass-deep">{eyebrow}</p>
            )}
            {title && (
              <h2 className="font-serif text-2xl font-normal tracking-[-0.015em] text-ink">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="mt-1.5 text-sm leading-relaxed text-muted-stone">{subtitle}</p>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

const POSITIVE_STATUSES = new Set([
  "CONFIRMED",
  "APPROVED",
  "VALID",
  "ISSUED",
  "COMPLETED",
  "ACTIVE",
  "DELIVERED",
  "SENT",
  "DEPOSITED",
  "PAID",
]);

const PENDING_STATUSES = new Set([
  "PENDING_APPROVAL",
  "PENDING_PAYMENT",
  "PENDING_VERIFICATION",
  "PENDING_REVIEW",
  "AWAITING_PAYMENT",
  "SCHEDULED",
  "PENDING",
  "SENDING",
  "MISSING_REQUIREMENTS",
]);

const ALERT_STATUSES = new Set([
  "VOIDED",
  "REVOKED",
  "REJECTED",
  "DECLINED",
  "CANCELLED",
  "FAILED",
  "FAILED_PERMANENT",
  "EXPIRED",
  "REFUNDED",
  "LIVE",
]);

function formatStatusLabel(status: string): string {
  return status
    .toLowerCase()
    .split("_")
    .map((word) => (word.length > 0 ? word[0].toUpperCase() + word.slice(1) : ""))
    .join(" ");
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const normalized = status.toUpperCase();
  let tone = "border-chiseled bg-travertine text-ink-secondary";

  if (POSITIVE_STATUSES.has(normalized)) {
    tone = "border-olive/25 bg-olive-wash text-olive";
  } else if (PENDING_STATUSES.has(normalized)) {
    tone = "border-brass/30 bg-brass-wash text-brass-deep";
  } else if (ALERT_STATUSES.has(normalized)) {
    tone = "border-crimson/25 bg-crimson-wash text-crimson-deep";
  }

  return (
    <span
      role="status"
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium",
        tone
      )}
    >
      {normalized === "LIVE" && (
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-crimson" aria-hidden="true" />
      )}
      {label ?? formatStatusLabel(status)}
    </span>
  );
}
