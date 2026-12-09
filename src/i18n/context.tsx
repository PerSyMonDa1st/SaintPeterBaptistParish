"use client";

import { usePathname, useRouter } from "next/navigation";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useTransition,
} from "react";
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE_MAX_AGE,
  LOCALE_COOKIE_NAME,
  localizePath,
  stripLocalePrefix,
  type Locale,
} from "./config";
import { getDictionary } from "./index";
import type { Dictionary } from "./types";

interface LocaleContextValue {
  locale: Locale;
  t: Dictionary;
  setLocale: (next: Locale) => void;
  isPending: boolean;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: DEFAULT_LOCALE,
  t: getDictionary(DEFAULT_LOCALE),
  setLocale: () => {},
  isPending: false,
});

export function LocaleProvider({
  initialLocale,
  children,
}: {
  initialLocale: Locale;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setLocaleState(initialLocale);
    if (typeof document !== "undefined") {
      document.documentElement.lang = initialLocale;
    }
  }, [initialLocale]);

  const setLocale = useCallback(
    (next: Locale) => {
      if (next === locale) return;
      if (typeof document !== "undefined") {
        document.cookie = `${LOCALE_COOKIE_NAME}=${encodeURIComponent(next)}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; SameSite=Lax`;
      }

      const { pathname: cleanPath } = stripLocalePrefix(pathname || "/");
      const search = typeof window !== "undefined" ? window.location.search : "";
      const targetUrl = `${localizePath(cleanPath, next)}${search}`;

      startTransition(() => {
        router.push(targetUrl);
      });
    },
    [locale, pathname, router]
  );

  const t = getDictionary(locale);

  return (
    <LocaleContext.Provider value={{ locale, t, setLocale, isPending }}>
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}

export function useTranslations(): Dictionary {
  return useContext(LocaleContext).t;
}
