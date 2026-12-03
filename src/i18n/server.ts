import { cookies } from "next/headers";
import { LOCALE_COOKIE_NAME, resolveLocale, type Locale } from "./config";
import { getDictionary } from "./index";
import type { Dictionary } from "./types";

export async function getServerLocale(): Promise<Locale> {
  try {
    const cookieStore = await cookies();
    return resolveLocale(cookieStore.get(LOCALE_COOKIE_NAME)?.value);
  } catch {
    return "en";
  }
}

export async function getServerI18n(): Promise<{ locale: Locale; t: Dictionary }> {
  const locale = await getServerLocale();
  return {
    locale,
    t: getDictionary(locale),
  };
}
