import { describe, expect, it } from "vitest";
import {
  DEFAULT_LOCALE,
  LOCALES,
  formatDayOfWeek,
  formatLocalizedDate,
  formatMassLanguage,
  formatStatusLabel,
  getDictionary,
  interpolate,
  isValidLocale,
  resolveLocale,
} from "@/i18n";

function collectLeafIssues(
  enNode: unknown,
  otherNode: unknown,
  path: string,
  issues: string[]
): void {
  if (typeof enNode === "string") {
    if (typeof otherNode !== "string") {
      issues.push(`${path}: expected string, got ${typeof otherNode}`);
      return;
    }
    if (otherNode.trim().length === 0) {
      issues.push(`${path}: empty translation string`);
    }
    return;
  }

  if (Array.isArray(enNode)) {
    if (!Array.isArray(otherNode)) {
      issues.push(`${path}: expected array`);
      return;
    }
    if (enNode.length !== otherNode.length) {
      issues.push(`${path}: array length ${otherNode.length} !== ${enNode.length}`);
      return;
    }
    enNode.forEach((item, index) => {
      collectLeafIssues(item, otherNode[index], `${path}[${index}]`, issues);
    });
    return;
  }

  if (enNode && typeof enNode === "object") {
    if (!otherNode || typeof otherNode !== "object" || Array.isArray(otherNode)) {
      issues.push(`${path}: expected object`);
      return;
    }
    const enRecord = enNode as Record<string, unknown>;
    const otherRecord = otherNode as Record<string, unknown>;

    const enKeys = Object.keys(enRecord);
    const otherKeys = Object.keys(otherRecord);

    for (const key of enKeys) {
      if (!(key in otherRecord)) {
        issues.push(`${path}.${key}: missing key`);
      } else {
        collectLeafIssues(enRecord[key], otherRecord[key], `${path}.${key}`, issues);
      }
    }

    for (const key of otherKeys) {
      if (!(key in enRecord)) {
        issues.push(`${path}.${key}: unexpected extra key`);
      }
    }
  }
}

describe("i18n dictionaries & helpers", () => {
  it("resolves valid and invalid locale values safely", () => {
    expect(DEFAULT_LOCALE).toBe("en");
    expect(isValidLocale("en")).toBe(true);
    expect(isValidLocale("tl")).toBe(true);
    expect(isValidLocale("bcl")).toBe(true);
    expect(isValidLocale("ceb")).toBe(false);
    expect(isValidLocale(null)).toBe(false);

    expect(resolveLocale("tl")).toBe("tl");
    expect(resolveLocale("bcl")).toBe("bcl");
    expect(resolveLocale("invalid")).toBe("en");
    expect(resolveLocale(undefined)).toBe("en");
  });

  it("maintains full key parity and non-empty strings across en, tl, and bcl", () => {
    const en = getDictionary("en");
    for (const locale of LOCALES) {
      const dict = getDictionary(locale);
      const issues: string[] = [];
      collectLeafIssues(en, dict, locale, issues);
      expect(issues).toEqual([]);
    }
  });

  it("formats weekdays, dates, statuses, mass languages, and templates across locales", () => {
    expect(formatDayOfWeek(0, "en")).toBe("Sunday");
    expect(formatDayOfWeek(0, "tl")).toBe("Linggo");
    expect(formatDayOfWeek(0, "bcl")).toBe("Domingo");

    const sampleIso = "2026-08-30T09:00:00+08:00";
    expect(formatLocalizedDate(sampleIso, "en", "long")).toBe("August 30, 2026");
    expect(formatLocalizedDate(sampleIso, "tl", "long")).toBe("Agosto 30, 2026");
    expect(formatLocalizedDate(sampleIso, "bcl", "long")).toBe("Agosto 30, 2026");

    expect(formatStatusLabel("PENDING_APPROVAL", "en")).toBe("Pending Approval");
    expect(formatStatusLabel("PENDING_APPROVAL", "tl")).toBe("Naghihintay ng Pag-apruba");
    expect(formatStatusLabel("PENDING_APPROVAL", "bcl")).toBe("Naghahalat nin Pag-aprubar");
    expect(formatStatusLabel("CUSTOM_NEW_STATUS", "bcl")).toBe("Custom New Status");

    expect(formatMassLanguage("English", "tl")).toBe("Ingles");
    expect(formatMassLanguage("Bilingual", "bcl")).toBe("Bilingguwal");
    expect(formatMassLanguage("Bikol / English", "bcl")).toBe("Bikol / Ingles");

    expect(interpolate("Ordained {year}", { year: 2015 })).toBe("Ordained 2015");
  });
});
