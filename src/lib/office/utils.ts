export function formatPeso(value: number | string | null | undefined, includeSymbol = true): string {
  const num = Number(value ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  const formatted = safe.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return includeSymbol ? `₱${formatted}` : formatted;
}

export function formatMoneyPlain(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  if (safe === 0) return "";
  return safe.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function getManilaNowParts(now = new Date()): {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  second: string;
} {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const map: Record<string, string> = {};
  for (const part of dtf.formatToParts(now)) {
    if (part.type !== "literal") map[part.type] = part.value;
  }
  const hour = map.hour === "24" ? "00" : map.hour;
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour,
    minute: map.minute,
    second: map.second,
  };
}

export function toManilaDateYYYYMMDD(now = new Date()): string {
  const p = getManilaNowParts(now);
  return `${p.year}-${p.month}-${p.day}`;
}

export function toManilaDateMMDDYYYY(now = new Date()): string {
  const p = getManilaNowParts(now);
  return `${p.month}-${p.day}-${p.year}`;
}

export function toManilaMonthYYYYMM(now = new Date()): string {
  const p = getManilaNowParts(now);
  return `${p.year}-${p.month}`;
}

export function isoToMmddyyyy(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return isoDate;
  return `${match[2]}-${match[3]}-${match[1]}`;
}

export function mmddyyyyToIso(mmddyyyy: string): string {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(mmddyyyy.trim());
  if (!match) return mmddyyyy;
  return `${match[3]}-${match[1]}-${match[2]}`;
}

export function formatMonthLabel(yyyyMm: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yyyyMm.trim());
  if (!match) return yyyyMm;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  return date.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatFullDateLabel(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return isoDate;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatTime12Hour(time24: string): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(time24.trim());
  if (!match) return time24;
  let h = Number(match[1]);
  const m = match[2];
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${m} ${ampm}`;
}

export function normalizeTimeTo24(input: string): string {
  const s = input.trim().toUpperCase();
  const match12 = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/.exec(s);
  if (match12) {
    let h = Number(match12[1]);
    const m = match12[2];
    if (match12[3] === "PM" && h < 12) h += 12;
    if (match12[3] === "AM" && h === 12) h = 0;
    return `${String(h).padStart(2, "0")}:${m}`;
  }
  const match24 = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (match24) {
    return `${match24[1].padStart(2, "0")}:${match24[2]}`;
  }
  return input.trim();
}

export function previousMonthMmYyyy(yyyyMm: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yyyyMm.trim());
  if (!match) return yyyyMm;
  let y = Number(match[1]);
  let m = Number(match[2]) - 1;
  if (m === 0) {
    m = 12;
    y -= 1;
  }
  return `${String(m).padStart(2, "0")}-${y}`;
}

export function parseMoneyInput(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const cleaned = String(value ?? "").replace(/[,₱\s]/g, "");
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : 0;
}

export function getRoleHomePath(position: string): string {
  const p = position.trim().toLowerCase();
  if (p === "oeconomus") return "/office/oeconomus";
  if (p === "parish priest") return "/office/priest";
  return "/office/transactions/receipts";
}

export function isDayWithinLastMonthWindow(now = new Date()): boolean {
  const day = Number(getManilaNowParts(now).day);
  return day >= 1 && day <= 7;
}
