import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import { parsePesosToCentavos } from "@/lib/finance/centavos";
import { HttpError } from "@/lib/http";
import { formatDatePht, formatTimePht } from "@/lib/time-slots";

export type ParsedMariBankCredit = {
  provider: "MARIBANK";
  referenceNo: string;
  amountCentavos: number;
  sourceBank: string;
  accountLast4: string | null;
  transactionAt: Date;
};

export type ParseMariBankResult =
  | { matched: true; credit: ParsedMariBankCredit }
  | { matched: false; reason: string };

const MONTH_INDEX: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

const PROFANITY_RE =
  /\b(fuck\w*|shit\w*|bitch\w*|asshole\w*|cunt\w*|bastard\w*|whore\w*|slut\w*|putang\s*ina\w*|tangina\w*|gago|gaga|ulol|tarantado|punyeta|leche|pakyu|hindot|kantot\w*|tite|pepe|pekpek|burat|kupal|bobo|inutil)\b/i;

export function normalizeBankReference(raw: string): string {
  return raw.trim().replace(/\s+/g, "").toUpperCase();
}

export function verifyBankEmailWebhookHmac(
  headers: Headers,
  rawBody: string,
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000)
): void {
  const tsHeader = headers.get("x-bank-email-timestamp")?.trim() ?? "";
  const sigHeader = headers.get("x-bank-email-signature")?.trim() ?? "";

  if (!/^\d+$/.test(tsHeader)) {
    throw new HttpError(401, "Invalid or missing X-Bank-Email-Timestamp header");
  }
  const timestampSec = Number(tsHeader);
  if (!Number.isSafeInteger(timestampSec) || Math.abs(nowSec - timestampSec) > 300) {
    throw new HttpError(401, "Webhook timestamp outside allowed 300s skew window");
  }

  const normalizedSig = sigHeader.replace(/^sha256=/i, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalizedSig)) {
    throw new HttpError(401, "Invalid or missing X-Bank-Email-Signature header");
  }

  const expectedHex = createHmac("sha256", secret)
    .update(`${tsHeader}.${rawBody}`, "utf8")
    .digest("hex");
  const actualBuf = Buffer.from(normalizedSig, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");

  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    throw new HttpError(401, "Invalid bank email webhook signature");
  }
}

function extractEmailAddress(fromHeader: string): string {
  if (/[\r\n]/.test(fromHeader)) return "";
  const brackets = fromHeader.match(/<[^<>]+>/g);
  let candidate = "";
  if (brackets && brackets.length > 1) {
    return "";
  } else if (brackets && brackets.length === 1) {
    const outside = fromHeader.replace(brackets[0], "");
    if (outside.includes("@") || outside.includes(",")) return "";
    candidate = brackets[0].slice(1, -1).trim().toLowerCase();
  } else {
    const trimmed = fromHeader.trim();
    if (/[;,\s]/.test(trimmed)) return "";
    candidate = trimmed.toLowerCase();
  }
  return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(candidate) ? candidate : "";
}

function domainMatchesAllowlist(domain: string, allowedDomains: string[]): boolean {
  const clean = domain.trim().toLowerCase().replace(/\.$/, "");
  if (!clean) return false;
  return allowedDomains.some((allowed) => {
    const target = allowed.trim().toLowerCase().replace(/\.$/, "");
    return clean === target || clean.endsWith(`.${target}`);
  });
}

function splitAuthResultsClauses(unfolded: string): string[] {
  const parts: string[] = [];
  let current = "";
  let parenDepth = 0;
  let inQuotes = false;
  let escaped = false;

  for (let i = 0; i < unfolded.length; i++) {
    const ch = unfolded[i];
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (inQuotes && ch === "\\") {
      current += ch;
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
      continue;
    }
    if (!inQuotes) {
      if (ch === "(") {
        parenDepth++;
      } else if (ch === ")" && parenDepth > 0) {
        parenDepth--;
      } else if (ch === ";" && parenDepth === 0) {
        const trimmed = current.trim();
        if (trimmed) parts.push(trimmed);
        current = "";
        continue;
      }
    }
    current += ch;
  }

  const tail = current.trim();
  if (tail) parts.push(tail);
  return parts;
}

export function verifyBankEmailAuth(input: {
  from: string;
  authResults?: string | null;
  allowedSender: string;
  allowedDkimDomains: string[];
  requireDkim: boolean;
  trustedAuthServIds?: string[];
}): { ok: true } | { ok: false; reason: string } {
  const sender = extractEmailAddress(input.from);
  if (!sender || sender !== input.allowedSender.trim().toLowerCase()) {
    return { ok: false, reason: "sender_mismatch" };
  }

  if (!input.requireDkim) {
    return { ok: true };
  }

  const unfolded = (input.authResults ?? "").replace(/\r?\n[ \t]+/g, " ");
  const tokens = splitAuthResultsClauses(unfolded);
  if (tokens.length < 2) {
    return { ok: false, reason: "missing_auth_results" };
  }

  const trustedIds = (input.trustedAuthServIds ?? ["mx.google.com", "google.com"])
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const authServId = tokens[0].split(/\s+/)[0].toLowerCase();
  if (!trustedIds.includes(authServId)) {
    return { ok: false, reason: "untrusted_authserv_id" };
  }

  const clauses = tokens.slice(1);
  if (clauses.some((c) => !/^[a-z0-9-]+(?:\/\d+)?\s*=\s*[a-z0-9-]+/i.test(c))) {
    return { ok: false, reason: "malformed_or_multiple_auth_results" };
  }

  if (clauses.some((c) => /^dmarc=(fail|permerror|temperror)\b/i.test(c))) {
    return { ok: false, reason: "dmarc_failed" };
  }
  if (clauses.some((c) => /^spf=(fail|softfail|permerror|temperror|neutral)\b/i.test(c))) {
    return { ok: false, reason: "spf_not_passed" };
  }

  const spfPassClauses = clauses.filter((t) => /^spf=pass\b/i.test(t));
  if (spfPassClauses.length === 0) {
    return { ok: false, reason: "spf_not_passed" };
  }
  const hasAlignedSpf = spfPassClauses.some((clause) => {
    const mailfromDomain =
      /\bsmtp\.mailfrom=(?:[^\s;@<>]*@)?([^\s;)>]+)/i.exec(clause)?.[1] ??
      /\bdomain of\s+(?:[^\s;@<>]*@)?([^\s;)>]+)/i.exec(clause)?.[1];
    return mailfromDomain ? domainMatchesAllowlist(mailfromDomain, input.allowedDkimDomains) : true;
  });
  const hasAlignedDmarc = clauses.some((clause) => {
    if (!/^dmarc=pass\b/i.test(clause)) return false;
    const fromDomain = /\bheader\.from=(?:[^\s;@<>]*@)?([^\s;)>]+)/i.exec(clause)?.[1] ?? "";
    return domainMatchesAllowlist(fromDomain, input.allowedDkimDomains);
  });
  if (!hasAlignedSpf && !hasAlignedDmarc) {
    return { ok: false, reason: "spf_domain_not_verified" };
  }

  const hasValidDkim = clauses.some((token) => {
    if (!/^dkim=pass\b/i.test(token)) return false;
    const dMatch = /\bheader\.d=([^\s;]+)/i.exec(token);
    const iMatch = /\bheader\.i=[^\s;@]*@([^\s;]+)/i.exec(token);
    const dkimDomain = dMatch?.[1] ?? iMatch?.[1] ?? "";
    return domainMatchesAllowlist(dkimDomain, input.allowedDkimDomains);
  });

  if (!hasValidDkim) {
    return { ok: false, reason: "dkim_domain_not_verified" };
  }

  return { ok: true };
}

function normalizeEmailBody(rawBody: string): string {
  let normalized = rawBody.replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ");
  if (/<(?:html|body|table|tr|td|div|p|br)\b/i.test(normalized)) {
    normalized = normalized
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
      .replace(/<[^>]+>/g, " ");
  }
  return normalized;
}

function parseMariBankTransactionTimePht(rawBody: string): Date | null {
  const m =
    /Transaction time:\s*(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?/i.exec(
      rawBody
    );
  if (!m) return null;

  const day = Number(m[1]);
  const monthIdx = MONTH_INDEX[m[2].toLowerCase()];
  const year = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = m[6] !== undefined ? Number(m[6]) : 0;

  if (
    monthIdx === undefined ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }

  const date = new Date(Date.UTC(year, monthIdx, day, hour - 8, minute, second));
  if (Number.isNaN(date.getTime())) return null;

  const expectedDate = `${year}-${String(monthIdx + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const expectedTime = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  if (formatDatePht(date) !== expectedDate || formatTimePht(date) !== expectedTime) {
    return null;
  }
  return date;
}

export function parseMariBankCreditEmail(
  rawBody: string,
  expectedAccountLast4?: string
): ParseMariBankResult {
  const body = normalizeEmailBody(rawBody);

  if (!/you have received a funds? transfer to your account\.?/i.test(body)) {
    return { matched: false, reason: "not_incoming_credit" };
  }

  const transactionAt = parseMariBankTransactionTimePht(body);
  if (!transactionAt) {
    return { matched: false, reason: "invalid_transaction_time" };
  }

  const fromMatch = /Transfer from:\s*([^\n]+)/i.exec(body);
  const sourceBank = (fromMatch?.[1] ?? "MariBank").trim().slice(0, 120);

  const toMatch = /Transfer to:\s*([^\n]+)/i.exec(body);
  const toLine = toMatch?.[1]?.trim() ?? "";
  const last4Match = /-\s*(\d{4})\b/.exec(toLine);
  const accountLast4 = last4Match?.[1] ?? null;

  if (expectedAccountLast4 && accountLast4 !== expectedAccountLast4) {
    return { matched: false, reason: "account_mismatch" };
  }

  const amountLineMatch = /Transfer amount:\s*([^\n]+)/i.exec(body);
  const amountLine = amountLineMatch?.[1]?.trim() ?? "";
  const phpMatch = /^(?:PHP|₱)\s*([\d,]+(?:\.\d{1,2})?)$/i.exec(amountLine);
  if (!phpMatch) {
    return { matched: false, reason: "invalid_amount_or_currency" };
  }

  let amountCentavos: number;
  try {
    amountCentavos = parsePesosToCentavos(phpMatch[1]);
  } catch {
    return { matched: false, reason: "invalid_amount_or_currency" };
  }

  const refMatch = /Reference No\.?:\s*([A-Za-z0-9][A-Za-z0-9\-]{5,127})/i.exec(body);
  if (!refMatch) {
    return { matched: false, reason: "missing_reference_no" };
  }
  const referenceNo = normalizeBankReference(refMatch[1]);

  return {
    matched: true,
    credit: {
      provider: "MARIBANK",
      referenceNo,
      amountCentavos,
      sourceBank,
      accountLast4,
      transactionAt,
    },
  };
}

export function computeEmvCrc16(payloadWithoutCrc: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payloadWithoutCrc.length; i++) {
    crc ^= payloadWithoutCrc.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function buildDynamicQrPhPayload(basePayload: string, amountCentavos: number): string {
  const clean = basePayload.trim();
  if (!Number.isSafeInteger(amountCentavos) || amountCentavos <= 0) {
    throw new Error("Invalid QR Ph amount in centavos");
  }
  if (clean.length < 20) {
    throw new Error("QR Ph base payload is too short");
  }

  const tags: Array<{ id: string; value: string }> = [];
  let idx = 0;
  let crcValue: string | null = null;
  let crcBodyEnd = -1;

  while (idx < clean.length) {
    if (idx + 4 > clean.length) {
      throw new Error("Malformed EMVCo TLV header");
    }
    const id = clean.slice(idx, idx + 2);
    const lenStr = clean.slice(idx + 2, idx + 4);
    if (!/^\d{2}$/.test(id) || !/^\d{2}$/.test(lenStr)) {
      throw new Error("Invalid EMVCo TLV tag or length");
    }
    const len = Number(lenStr);
    const valueStart = idx + 4;
    const valueEnd = valueStart + len;
    if (valueEnd > clean.length) {
      throw new Error("Truncated EMVCo TLV value");
    }
    const value = clean.slice(valueStart, valueEnd);

    if (id === "63") {
      if (len !== 4 || valueEnd !== clean.length) {
        throw new Error("Invalid EMVCo CRC tag 63");
      }
      crcValue = value.toUpperCase();
      crcBodyEnd = valueStart;
      break;
    }

    tags.push({ id, value });
    idx = valueEnd;
  }

  if (!crcValue || crcBodyEnd < 0) {
    throw new Error("Missing EMVCo CRC tag 63");
  }
  const expectedCrc = computeEmvCrc16(clean.slice(0, crcBodyEnd));
  if (expectedCrc !== crcValue) {
    throw new Error("QR Ph base payload CRC verification failed");
  }

  const amountStr = (amountCentavos / 100).toFixed(2);
  const filtered = tags
    .filter((t) => t.id !== "54")
    .map((t) => (t.id === "01" ? { id: "01", value: "12" } : t));

  const currencyIdx = filtered.findIndex((t) => t.id === "53");
  const amountTag = { id: "54", value: amountStr };
  if (currencyIdx >= 0) {
    filtered.splice(currencyIdx + 1, 0, amountTag);
  } else {
    filtered.push(amountTag);
  }

  const body =
    filtered
      .map((t) => `${t.id}${String(t.value.length).padStart(2, "0")}${t.value}`)
      .join("") + "6304";
  return `${body}${computeEmvCrc16(body)}`;
}

export async function generateMariBankQrPresentation(
  amountCentavos: number,
  basePayload?: string
): Promise<{ qrDataUrl: string | null; qrImageUrl: string; isDynamicQr: boolean }> {
  const staticUrl = "/images/maribank-qr.png";
  const trimmed = basePayload?.trim();
  if (!trimmed) {
    return { qrDataUrl: null, qrImageUrl: staticUrl, isDynamicQr: false };
  }

  try {
    const payload = buildDynamicQrPhPayload(trimmed, amountCentavos);
    const qrDataUrl = await QRCode.toDataURL(payload, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: "M",
    });
    return { qrDataUrl, qrImageUrl: staticUrl, isDynamicQr: true };
  } catch {
    return { qrDataUrl: null, qrImageUrl: staticUrl, isDynamicQr: false };
  }
}

export function deriveScopedIdempotencyKey(
  scope: "donation:maribank" | "mass:maribank",
  rawKey: string,
  payloadFields: readonly (string | number | boolean | null | undefined)[]
): string {
  return createHash("sha256")
    .update(JSON.stringify([scope, rawKey.trim(), ...payloadFields]), "utf8")
    .digest("hex");
}

export function screenIntentionContent(text: string): { flagged: boolean; reason?: string } {
  const normalized = text
    .replace(/[\u200B-\u200D\uFEFF\u00AD\u2060]/g, "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
  if (!normalized) return { flagged: false };

  if (/(?:https?:\/\/|www\.)\S+/i.test(normalized)) {
    return { flagged: true, reason: "contains_url" };
  }
  if (/(.)\1{11,}/.test(normalized)) {
    return { flagged: true, reason: "repeated_characters" };
  }
  if (PROFANITY_RE.test(normalized)) {
    return { flagged: true, reason: "profanity_or_abuse" };
  }
  return { flagged: false };
}
