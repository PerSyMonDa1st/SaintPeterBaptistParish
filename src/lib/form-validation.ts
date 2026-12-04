import { phtDateTimeToIso, todayPhtDateString } from "@/lib/time-slots";

export type FieldErrors<K extends string = string> = Partial<Record<K, string>>;

export const PH_MOBILE_REGEX = /^09\d{9}$/;

export const ALLOWED_ATTACHMENT_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export const ALLOWED_ATTACHMENT_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".pdf",
] as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PERSON_NAME_RE = /^[\p{L}\s.'-]+$/u;
const UNICODE_LETTER_RE = /\p{L}/gu;
const TIME_HH_MM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const BANK_REF_RE = /^[A-Za-z0-9\s-]{4,128}$/;
const TRACKING_CODE_RE = /^[A-Za-z0-9-]{6,40}$/;
const YEAR_4_DIGIT_RE = /^\d{4}$/;
const FLEXIBLE_PHONE_RE = /^[\d\s+().-]+$/;
const MAX_PESO_AMOUNT = 1_000_000_000;

export function omitFieldError<K extends string>(
  prev: FieldErrors<K>,
  ...fields: K[]
): FieldErrors<K> {
  if (!fields.some((field) => Boolean(prev[field]))) return prev;
  const next = { ...prev };
  for (const field of fields) {
    delete next[field];
  }
  return next;
}

export function sanitizePhMobileInput(value: string): string {
  return value.replace(/\D/g, "").slice(0, 11);
}

export function isValidEmail(value: string): boolean {
  const trimmed = value.trim();
  return EMAIL_RE.test(trimmed);
}

export function isValidPhone(value: string): boolean {
  return PH_MOBILE_REGEX.test(value.trim());
}

export function isValidFlexiblePhone(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length < 5 || trimmed.length > 40) return false;
  if (!FLEXIBLE_PHONE_RE.test(trimmed)) return false;
  const digitCount = (trimmed.match(/\d/g) ?? []).length;
  return digitCount >= 5;
}

export function isValidPortraitUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 255) return false;
  if (trimmed.startsWith("/images/")) {
    return (
      !trimmed.includes("..") &&
      !trimmed.includes("\\") &&
      !/%2e|%2f|%5c/i.test(trimmed)
    );
  }
  try {
    return new URL(trimmed).protocol === "https:";
  } catch {
    return false;
  }
}

export function isValidPersonName(
  value: string,
  opts?: { min?: number; max?: number }
): boolean {
  const min = opts?.min ?? 2;
  const max = opts?.max ?? 160;
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    return false;
  }
  if (!PERSON_NAME_RE.test(trimmed)) {
    return false;
  }
  const letterCount = (trimmed.match(UNICODE_LETTER_RE) ?? []).length;
  return letterCount >= 2;
}

export function parsePositiveCentavos(pesoStr: string, minCentavos = 1): number | null {
  const trimmed = pesoStr.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0 || num > MAX_PESO_AMOUNT) {
    return null;
  }
  const centavos = Math.round(num * 100);
  return centavos >= minCentavos ? centavos : null;
}

export function parseNonNegativeCentavos(pesoStr: string): number | null {
  const trimmed = pesoStr.trim();
  if (!trimmed) return 0;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0 || num > MAX_PESO_AMOUNT) {
    return null;
  }
  return Math.round(num * 100);
}

export function isValidIsoDate(value: string): boolean {
  return phtDateTimeToIso(value, "12:00") !== null;
}

export function isDateNotInPast(
  dateStr: string,
  todayPht: string = todayPhtDateString()
): boolean {
  if (!isValidIsoDate(dateStr)) return false;
  return dateStr.trim() >= todayPht;
}

export function isValidTimeHhMm(value: string): boolean {
  return TIME_HH_MM_RE.test(value.trim());
}

export function isValidBankRef(value: string): boolean {
  return BANK_REF_RE.test(value.trim());
}

export function isValidTrackingCode(value: string): boolean {
  return TRACKING_CODE_RE.test(value.trim());
}

export function isValidApproxYear(
  value: string,
  maxYear: number = new Date().getFullYear()
): boolean {
  const trimmed = value.trim();
  if (!YEAR_4_DIGIT_RE.test(trimmed)) return false;
  const year = Number(trimmed);
  return year >= 1900 && year <= maxYear;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function validateAttachmentFile(
  file: File | null,
  opts: {
    required?: boolean;
    maxBytes: number;
    messages: {
      required?: string;
      empty: string;
      tooLarge: string;
      invalidType: string;
    };
  }
): string | null {
  if (!file) {
    return opts.required ? (opts.messages.required ?? opts.messages.empty) : null;
  }
  if (file.size <= 0) {
    return opts.messages.empty;
  }
  if (file.size > opts.maxBytes) {
    return opts.messages.tooLarge;
  }

  const normalizedMime = file.type.toLowerCase();
  const hasAllowedMime = (ALLOWED_ATTACHMENT_MIMES as readonly string[]).includes(
    normalizedMime
  );

  if (hasAllowedMime) {
    return null;
  }

  if (normalizedMime === "" || normalizedMime === "application/octet-stream") {
    const lowerName = file.name.toLowerCase();
    const hasAllowedExt = ALLOWED_ATTACHMENT_EXTENSIONS.some((ext) =>
      lowerName.endsWith(ext)
    );
    if (hasAllowedExt) {
      return null;
    }
  }

  return opts.messages.invalidType;
}

export function parseApiFormError<K extends string = string>(
  data: unknown,
  opts: {
    fallback: string;
    validationFallback?: string;
    fieldMap?: Record<string, K>;
    fieldMessages?: Partial<Record<K, string>>;
  }
): { formError: string; fieldErrors: FieldErrors<K> } {
  const fieldErrors: FieldErrors<K> = {};
  let serverError: string | undefined;

  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    if (typeof record.error === "string" && record.error.trim().length > 0) {
      serverError = record.error;
    }
    if (record.details && typeof record.details === "object" && !Array.isArray(record.details)) {
      const details = record.details as Record<string, unknown>;
      for (const [rawKey, value] of Object.entries(details)) {
        if (!Array.isArray(value)) continue;
        const firstMsg = value.find(
          (item): item is string => typeof item === "string" && item.trim().length > 0
        );
        if (!firstMsg) continue;
        const mappedKey = opts.fieldMap?.[rawKey] ?? (rawKey as K);
        fieldErrors[mappedKey] = opts.fieldMessages?.[mappedKey] ?? firstMsg;
      }
    }
  }

  const hasFieldErrors = Object.keys(fieldErrors).length > 0;
  const formError =
    hasFieldErrors && serverError === "Validation failed"
      ? (opts.validationFallback ?? opts.fallback)
      : (serverError ?? opts.fallback);

  return { formError, fieldErrors };
}

export function focusFirstInvalidField(form: HTMLFormElement | null): void {
  if (!form || typeof window === "undefined") return;
  window.requestAnimationFrame(() => {
    const firstInvalid = form.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!firstInvalid) return;
    firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" });
    firstInvalid.focus({ preventScroll: true });
  });
}
