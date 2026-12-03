import type { Locale } from "./config";
import { bclDictionary } from "./dictionaries/bcl";
import { enDictionary } from "./dictionaries/en";
import { tlDictionary } from "./dictionaries/tl";
import type { Dictionary } from "./types";

const DICTIONARIES: Record<Locale, Dictionary> = {
  en: enDictionary,
  tl: tlDictionary,
  bcl: bclDictionary,
};

export function getDictionary(locale: Locale): Dictionary {
  return DICTIONARIES[locale] ?? enDictionary;
}

export * from "./config";
export * from "./content-overlays";
export * from "./format";
export type { DeepString, Dictionary } from "./types";
