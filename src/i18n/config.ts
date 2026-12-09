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

export function stripLocalePrefix(pathname: string): {
  locale: Locale | null;
  pathname: string;
} {
  const normalized = pathname.startsWith("/") ? pathname : `/${pathname}`;
  const match = normalized.match(/^\/(en|tl|bcl)(?=\/|$)(.*)$/);
  if (!match) {
    return { locale: null, pathname: normalized || "/" };
  }
  const rest = match[2];
  return {
    locale: match[1] as Locale,
    pathname: rest && rest.length > 0 ? rest : "/",
  };
}

export function localizePath(path: string, locale: Locale): string {
  if (
    !path ||
    path.startsWith("#") ||
    /^(?:https?:)?\/\//i.test(path) ||
    /^(?:mailto|tel):/i.test(path)
  ) {
    return path;
  }

  const hashIdx = path.indexOf("#");
  const hash = hashIdx >= 0 ? path.slice(hashIdx) : "";
  const beforeHash = hashIdx >= 0 ? path.slice(0, hashIdx) : path;
  const queryIdx = beforeHash.indexOf("?");
  const query = queryIdx >= 0 ? beforeHash.slice(queryIdx) : "";
  const rawPathname = queryIdx >= 0 ? beforeHash.slice(0, queryIdx) : beforeHash;

  if (
    rawPathname === "/admin" ||
    rawPathname.startsWith("/admin/") ||
    rawPathname.startsWith("/api/")
  ) {
    return path;
  }

  const { pathname: cleanPathname } = stripLocalePrefix(rawPathname || "/");
  const normalizedBase = cleanPathname.startsWith("/") ? cleanPathname : `/${cleanPathname}`;
  if (locale === DEFAULT_LOCALE) {
    return `${normalizedBase}${query}${hash}`;
  }

  const prefixedBase =
    normalizedBase === "/" ? `/${locale}` : `/${locale}${normalizedBase}`;
  return `${prefixedBase}${query}${hash}`;
}
