const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PHT_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const PHT_TIME_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Manila",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function isValidUuid(id: string): boolean {
  return UUID_RE.test(id);
}

/** Returns current YYYY-MM-DD in Asia/Manila (PHT, UTC+8). */
export function todayPhtDateString(now: Date = new Date()): string {
  return PHT_DATE_FORMATTER.format(now);
}

/** Formats a Date to YYYY-MM-DD in Asia/Manila. */
export function formatDatePht(date: Date): string {
  return PHT_DATE_FORMATTER.format(date);
}

/** Formats a Date to HH:mm (24h) in Asia/Manila. */
export function formatTimePht(date: Date): string {
  return PHT_TIME_FORMATTER.format(date);
}

/** Returns true if YYYY-MM-DD is a valid calendar date in PHT. */
export function isValidCalendarDate(dateStr: string): boolean {
  return phtDateTimeToIso(dateStr, "12:00") !== null;
}

/** Returns true if HH:mm or HH:mm:ss is a valid 24-hour clock time. */
export function isValidClockTime(timeStr: string): boolean {
  const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(timeStr.trim());
  if (!m) return false;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  const second = m[3] !== undefined ? Number(m[3]) : 0;
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59 && second >= 0 && second <= 59;
}

/**
 * Converts a PHT calendar date (YYYY-MM-DD) and time (HH:mm or HH:mm:ss) to UTC ISO string.
 * Rejects impossible calendar dates (e.g. 2027-02-30) and never throws RangeError.
 */
export function phtDateTimeToIso(dateStr: string, timeStr: string): string | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  const timeMatch = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(timeStr.trim());
  if (!dateMatch || !timeMatch) return null;

  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const second = timeMatch[3] !== undefined ? Number(timeMatch[3]) : 0;
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }

  const hhMm = `${timeMatch[1]}:${timeMatch[2]}`;
  const ss = String(second).padStart(2, "0");
  const parsed = new Date(`${dateMatch[0]}T${hhMm}:${ss}+08:00`);
  if (Number.isNaN(parsed.getTime())) return null;

  // Verify calendar did not roll over (e.g. Feb 30 -> Mar 2)
  const checkDate = formatDatePht(parsed);
  if (checkDate !== dateMatch[0]) return null;
  if (formatTimePht(parsed) !== hhMm) return null;

  return parsed.toISOString();
}

function normalizePgTimestamp(raw: string): string {
  let s = raw.trim();
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
    s = s.slice(1, -1);
  }
  // Replace space separator between date and time with 'T'
  s = s.replace(/^(\d{4}-\d{2}-\d{2})\s+/, "$1T");
  // Normalize +00 / -00 / +08 offsets to +00:00 etc.
  s = s.replace(/([+-]\d{2})$/, "$1:00");
  return s;
}

/** Safely parses a PostgreSQL tstzrange literal string into start/end Date objects. */
export function parseTstzRange(
  range: string | null | undefined
): { start: Date; end: Date } | null {
  if (!range) return null;
  const trimmed = range.trim();
  if (trimmed.length < 3 || trimmed === "empty") return null;

  const inner = trimmed.slice(1, -1);
  const commaIdx = inner.indexOf(",");
  if (commaIdx <= 0) return null;

  const startRaw = inner.slice(0, commaIdx);
  const endRaw = inner.slice(commaIdx + 1);
  if (!startRaw || !endRaw) return null;

  const start = new Date(normalizePgTimestamp(startRaw));
  const end = new Date(normalizePgTimestamp(endRaw));
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return null;
  }
  return { start, end };
}

/** Formats a PostgreSQL tstzrange in Asia/Manila for table display. */
export function formatTstzRangePht(range: string | null | undefined): string {
  if (!range) return "—";
  const parsed = parseTstzRange(range);
  if (!parsed) return range;

  const startDate = formatDatePht(parsed.start);
  const endDate = formatDatePht(parsed.end);
  const startTime = formatTimePht(parsed.start);
  const endTime = formatTimePht(parsed.end);

  if (startDate === endDate) {
    return `${startDate} · ${startTime}–${endTime} PHT`;
  }
  return `${startDate} ${startTime} – ${endDate} ${endTime} PHT`;
}

/** Extracts YYYY-MM-DD and HH:mm PHT inputs from a tstzrange for form prefill. */
export function tstzRangeToPhtInputs(
  range: string | null | undefined,
  fallbackDate: string = todayPhtDateString()
): { date: string; endDate: string; startTime: string; endTime: string } {
  const parsed = parseTstzRange(range);
  if (!parsed) {
    return { date: fallbackDate, endDate: fallbackDate, startTime: "10:00", endTime: "11:00" };
  }
  return {
    date: formatDatePht(parsed.start),
    endDate: formatDatePht(parsed.end),
    startTime: formatTimePht(parsed.start),
    endTime: formatTimePht(parsed.end),
  };
}

/** Extracts YYYY-MM-DD and HH:mm PHT inputs from ISO timestamps for Parish Event edit modals. */
export function isoToPhtInputs(
  startsAtIso: string,
  endsAtIso: string,
  fallbackDate: string = todayPhtDateString()
): { date: string; endDate: string; startTime: string; endTime: string } {
  const start = new Date(startsAtIso);
  const end = new Date(endsAtIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { date: fallbackDate, endDate: fallbackDate, startTime: "09:00", endTime: "11:00" };
  }
  return {
    date: formatDatePht(start),
    endDate: formatDatePht(end),
    startTime: formatTimePht(start),
    endTime: formatTimePht(end),
  };
}
