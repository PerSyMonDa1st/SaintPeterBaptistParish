import { randomBytes } from "node:crypto";

const TRACKING_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // Crockford-like unambiguous 32 chars (5 bits/char)

/** Generates a time-ordered RFC 9562 UUIDv7 string using node:crypto. */
export function uuidv7(): string {
  const bytes = randomBytes(16);
  const now = BigInt(Date.now());
  bytes[0] = Number((now >> 40n) & 0xffn);
  bytes[1] = Number((now >> 32n) & 0xffn);
  bytes[2] = Number((now >> 24n) & 0xffn);
  bytes[3] = Number((now >> 16n) & 0xffn);
  bytes[4] = Number((now >> 8n) & 0xffn);
  bytes[5] = Number(now & 0xffn);
  bytes[6] = (bytes[6] & 0x0f) | 0x70; // version 7
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 10
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Generates an unguessable public tracking code with 80 bits of entropy: SPBP-XXXX-XXXX-XXXX-XXXX. */
export function generateTrackingCode(prefix = "SPBP"): string {
  const bytes = randomBytes(16); // 128 bits -> pick 16 unambiguous 5-bit chars = 80 bits
  let chars = "";
  for (let i = 0; i < 16; i++) {
    chars += TRACKING_ALPHABET[bytes[i] & 31];
  }
  return `${prefix}-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}-${chars.slice(12, 16)}`;
}
