"use client";

import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export interface WorkspaceSectionTab {
  id: string;
  label: string;
  count?: number;
  tone?: "default" | "alert";
}

export interface AdminWorkspaceBarProps {
  eyebrow: string;
  title: string;
  subtitle: string;
  sections: readonly WorkspaceSectionTab[];
  activeSection: string;
  onSelect: (id: string) => void;
  allLabel?: string;
}

export function useWorkspaceSection(validIds: readonly string[]) {
  const [activeSection, setActiveSection] = useState<string>("all");

  useEffect(() => {
    const view = new URLSearchParams(window.location.search).get("view");
    if (view && validIds.includes(view)) {
      setActiveSection(view);
    }
    // Only sync initial ?view= parameter once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectSection = useCallback(
    (next: string) => {
      const normalized = next === "all" || validIds.includes(next) ? next : "all";
      setActiveSection(normalized);
      const url = new URL(window.location.href);
      if (normalized === "all") {
        url.searchParams.delete("view");
      } else {
        url.searchParams.set("view", normalized);
      }
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    },
    [validIds]
  );

  return [activeSection, selectSection] as const;
}

export function AdminWorkspaceBar({
  eyebrow,
  title,
  subtitle,
  sections,
  activeSection,
  onSelect,
  allLabel = "All Sections",
}: AdminWorkspaceBarProps) {
  const allActive = activeSection === "all";

  return (
    <section
      aria-label={title}
      className="rounded-3xl border border-chiseled bg-paper px-5 py-5 shadow-xs sm:px-7"
    >
      <div className="space-y-1">
        <p className="font-serif text-sm italic text-brass-deep">{eyebrow}</p>
        <h1 className="font-serif text-2xl font-normal tracking-[-0.015em] text-ink sm:text-3xl">
          {title}
        </h1>
        <p className="text-xs leading-relaxed text-muted-stone sm:text-sm">{subtitle}</p>
      </div>

      <nav aria-label={`${title} sections`} className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={allActive}
          onClick={() => onSelect("all")}
          className={cn(
            "inline-flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition-colors",
            allActive
              ? "bg-umber text-walnut-ink"
              : "border border-chiseled bg-limestone text-ink-secondary hover:bg-travertine hover:text-ink"
          )}
        >
          <span>{allLabel}</span>
        </button>

        {sections.map((section) => {
          const isActive = activeSection === section.id;
          const isAlert = section.tone === "alert" && (section.count ?? 0) > 0;
          return (
            <button
              key={section.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => onSelect(section.id)}
              className={cn(
                "inline-flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition-colors",
                isActive
                  ? "bg-umber text-walnut-ink"
                  : "border border-chiseled bg-limestone text-ink-secondary hover:bg-travertine hover:text-ink"
              )}
            >
              <span>{section.label}</span>
              {typeof section.count === "number" && (
                <span
                  className={cn(
                    "tabular-nums rounded-full px-2 py-0.5 text-[11px] font-semibold leading-none",
                    isActive
                      ? "bg-paper/20 text-walnut-ink"
                      : isAlert
                        ? "bg-crimson-wash text-crimson-deep"
                        : "bg-travertine text-muted-stone"
                  )}
                >
                  {section.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </section>
  );
}
