const MANILA_TZ = "Asia/Manila";

const phtDatePartsFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: MANILA_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

function extractParts(date: Date): Record<string, string> {
  const parts: Record<string, string> = {};
  for (const part of phtDatePartsFormatter.formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = part.value;
  }
  return parts;
}

/** Returns YYYY-MM-DD in Asia/Manila (UTC+8). */
export function toPhtDateString(date: Date = new Date()): string {
  const p = extractParts(date);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Returns integer fiscal year in Asia/Manila (UTC+8). */
export function toPhtFiscalYear(date: Date = new Date()): number {
  return Number(extractParts(date).year);
}

/** Formats a UTC Date in human-readable Asia/Manila time. */
export function formatPhtDateTime(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const p = extractParts(d);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute} PHT`;
}

/** Converts a PHT YYYY-MM-DD date boundary ('start' | 'end') to a UTC Date. */
export function phtDateBoundaryToUtc(dateYmd: string, boundary: "start" | "end"): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateYmd)) {
    throw new Error(`Invalid PHT date string: ${dateYmd}`);
  }
  const time = boundary === "start" ? "00:00:00.000+08:00" : "23:59:59.999+08:00";
  return new Date(`${dateYmd}T${time}`);
}

/** Parses a PHT local date + HH:mm into a UTC Date. */
export function phtLocalToUtc(dateYmd: string, timeHm: string): Date {
  const normalizedTime = timeHm.length === 5 ? `${timeHm}:00` : timeHm;
  return new Date(`${dateYmd}T${normalizedTime}+08:00`);
}
