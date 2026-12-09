import { notFound } from "next/navigation";
import { isValidLocale, type Locale } from "./config";
import { getDictionary } from "./index";
import type { Dictionary } from "./types";

export function getRouteI18n(rawLocale: string): { locale: Locale; t: Dictionary } {
  if (!isValidLocale(rawLocale)) {
    notFound();
  }
  return {
    locale: rawLocale,
    t: getDictionary(rawLocale),
  };
}
