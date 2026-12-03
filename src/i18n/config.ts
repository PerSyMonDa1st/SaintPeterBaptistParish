export const LOCALES = ["en", "tl", "bcl"] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

export const LOCALE_COOKIE_NAME = "spbp_locale";

export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export interface LocaleMeta {
  code: Locale;
  shortLabel: string;
  nativeLabel: string;
  ogLocale: string;
}

export const LOCALE_META: Record<Locale, LocaleMeta> = {
  en: {
    code: "en",
    shortLabel: "EN",
    nativeLabel: "English",
    ogLocale: "en_PH",
  },
  tl: {
    code: "tl",
    shortLabel: "TL",
    nativeLabel: "Tagalog",
    ogLocale: "tl_PH",
  },
  bcl: {
    code: "bcl",
    shortLabel: "BCL",
    nativeLabel: "Bikol",
    ogLocale: "bcl_PH",
  },
};

export function isValidLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export function resolveLocale(value: unknown): Locale {
  return isValidLocale(value) ? value : DEFAULT_LOCALE;
}
