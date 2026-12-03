import type { Locale } from "./config";
import { bclCommon } from "./dictionaries/bcl/common";
import { enCommon } from "./dictionaries/en/common";
import { tlCommon } from "./dictionaries/tl/common";

const COMMON_BY_LOCALE = {
  en: enCommon,
  tl: tlCommon,
  bcl: bclCommon,
} as const;

export function interpolate(
  template: string,
  vars: Record<string, string | number>
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : match
  );
}

export function formatDayOfWeek(dayIndex: number, locale: Locale): string {
  const days = COMMON_BY_LOCALE[locale]?.weekdays ?? enCommon.weekdays;
  return days[dayIndex] ?? enCommon.weekdays[dayIndex] ?? "";
}

function extractPhtDateParts(date: Date): {
  year: number;
  monthIndex: number;
  day: number;
  hour12: number;
  minute: string;
  period: "AM" | "PM";
} | null {
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  const year = Number(get("year"));
  const monthIndex = Number(get("month")) - 1;
  const day = Number(get("day"));
  const hour12 = Number(get("hour"));
  const minute = get("minute").padStart(2, "0");
  const dayPeriodRaw = get("dayPeriod").toUpperCase();
  const period: "AM" | "PM" = dayPeriodRaw === "PM" ? "PM" : "AM";

  if (!Number.isFinite(year) || !Number.isFinite(monthIndex) || !Number.isFinite(day)) {
    return null;
  }

  return { year, monthIndex, day, hour12, minute, period };
}

export function formatLocalizedDate(
  dateInput: Date | string,
  locale: Locale,
  style: "long" | "short" = "long"
): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  const parts = extractPhtDateParts(date);
  if (!parts) return "";
  const common = COMMON_BY_LOCALE[locale] ?? enCommon;
  const months = style === "short" ? common.monthsShort : common.monthsLong;
  const monthName = months[parts.monthIndex] ?? enCommon.monthsLong[parts.monthIndex] ?? "";
  return `${monthName} ${parts.day}, ${parts.year}`;
}

export function formatLocalizedTime12h(dateInput: Date | string): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  const parts = extractPhtDateParts(date);
  if (!parts) return "";
  return `${parts.hour12}:${parts.minute} ${parts.period}`;
}

export function formatLocalizedDateTime(dateInput: Date | string, locale: Locale): string {
  const dateStr = formatLocalizedDate(dateInput, locale, "short");
  const timeStr = formatLocalizedTime12h(dateInput);
  if (!dateStr) return timeStr;
  return `${dateStr}, ${timeStr}`;
}

export function formatTime24To12h(time24: string): string {
  const [hourStr = "0", minuteStr = "00"] = time24.split(":");
  const hour = Number(hourStr);
  if (!Number.isFinite(hour)) return time24.slice(0, 5);
  const period = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}:${minuteStr} ${period}`;
}

export function formatStatusLabel(status: string, locale: Locale): string {
  const normalized = status.trim().toUpperCase();
  const statuses = COMMON_BY_LOCALE[locale]?.statuses as Record<string, string> | undefined;
  if (statuses && Object.prototype.hasOwnProperty.call(statuses, normalized)) {
    return statuses[normalized];
  }
  return status
    .toLowerCase()
    .split("_")
    .map((word) => (word.length > 0 ? word[0].toUpperCase() + word.slice(1) : ""))
    .join(" ");
}

export function formatMassLanguage(language: string, locale: Locale): string {
  const trimmed = language.trim();
  const lower = trimmed.toLowerCase();
  const labels = (COMMON_BY_LOCALE[locale] ?? enCommon).massLanguages;

  if (lower === "english") return labels.english;
  if (lower === "tagalog") return labels.tagalog;
  if (lower === "bikol" || lower === "bicol") return labels.bikol;
  if (lower === "bilingual") return labels.bilingual;
  if (lower === "tagalog / english" || lower === "tagalog/english") return labels.tagalogEnglish;
  if (lower === "bikol / english" || lower === "bikol/english" || lower === "bicol / english") {
    return labels.bikolEnglish;
  }
  if (lower === "tagalog / bikol" || lower === "tagalog/bikol" || lower === "tagalog / bicol") {
    return labels.tagalogBikol;
  }
  return trimmed;
}
