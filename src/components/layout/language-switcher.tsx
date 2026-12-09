"use client";

import { Check, ChevronDown, Globe } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LOCALES, LOCALE_META, type Locale } from "@/i18n/config";
import { useLocale } from "@/i18n/context";
import { cn } from "@/lib/utils";

export function LanguageSwitcher({
  variant = "desktop",
  overHero = false,
  onSelectLocale,
}: {
  variant?: "desktop" | "mobile";
  overHero?: boolean;
  onSelectLocale?: () => void;
}) {
  const { locale, setLocale, t } = useLocale();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function handleChoose(next: Locale) {
    setLocale(next);
    setOpen(false);
    onSelectLocale?.();
  }

  if (variant === "mobile") {
    return (
      <div className="mt-4 border-t border-parchment pt-4">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-stone">
          <Globe className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t.common.languageSwitcher.label}</span>
        </div>
        <div
          role="radiogroup"
          aria-label={t.common.languageSwitcher.label}
          className="grid grid-cols-3 gap-1.5 rounded-lg border border-chiseled bg-limestone p-1"
        >
          {LOCALES.map((code) => {
            const meta = LOCALE_META[code];
            const active = locale === code;
            return (
              <button
                key={code}
                type="button"
                role="radio"
                aria-checked={active}
                data-locale={code}
                onClick={() => handleChoose(code)}
                className={cn(
                  "rounded-md px-2.5 py-2 text-xs font-semibold transition-colors",
                  active
                    ? "bg-umber text-walnut-ink shadow-xs"
                    : "text-muted-stone hover:text-ink"
                )}
              >
                {meta.nativeLabel}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const currentMeta = LOCALE_META[locale];

  return (
    <div ref={containerRef} className="relative hidden lg:block">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${currentMeta.shortLabel} — ${t.common.languageSwitcher.label}: ${currentMeta.nativeLabel}`}
        data-testid="language-switcher-trigger"
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1.5 text-xs font-medium tracking-[0.01em] transition-colors duration-200",
          overHero
            ? "border-walnut-ink/30 bg-ink/45 text-walnut-ink hover:border-walnut-ink/60 hover:bg-walnut-ink/15"
            : "border-chiseled bg-limestone text-ink hover:border-umber hover:bg-travertine"
        )}
      >
        <Globe className="h-3.5 w-3.5 shrink-0 opacity-85" aria-hidden="true" />
        <span>{currentMeta.shortLabel}</span>
        <ChevronDown
          className={cn("h-3 w-3 opacity-75 transition-transform duration-150", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={t.common.languageSwitcher.label}
          className="absolute right-0 top-full z-50 mt-2 w-44 rounded-xl border border-chiseled bg-paper p-1.5 text-ink shadow-lg"
        >
          {LOCALES.map((code) => {
            const meta = LOCALE_META[code];
            const active = locale === code;
            return (
              <button
                key={code}
                type="button"
                role="option"
                aria-selected={active}
                data-locale={code}
                onClick={() => handleChoose(code)}
                className={cn(
                  "flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors",
                  active
                    ? "bg-travertine font-semibold text-umber"
                    : "text-ink-secondary hover:bg-limestone hover:text-ink"
                )}
              >
                <span>{meta.nativeLabel}</span>
                {active && <Check className="h-3.5 w-3.5 text-umber" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
