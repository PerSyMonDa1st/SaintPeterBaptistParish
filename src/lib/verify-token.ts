import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getEnv } from "./env";

/** Creates a compact, tamper-evident HMAC-signed opaque token (fits in VARCHAR(96)). */
export function createVerificationToken(docKind: "OR" | "CERT", entityId: string): string {
  const secret = getEnv().QR_SIGNING_SECRET;
  const nonce = randomBytes(8).toString("hex");
  const payload = `${docKind}.${entityId.replace(/-/g, "")}.${nonce}`;
  const sig = createHmac("sha256", secret).update(payload).digest("base64url").slice(0, 22);
  return `${payload}.${sig}`;
}

/** Verifies the HMAC signature on a verification token in constant time. */
export function isValidVerificationTokenSignature(token: string): boolean {
  const parts = token.split(".");
  if (parts.length !== 4) return false;
  const [docKind, compactId, nonce, providedSig] = parts;
  if ((docKind !== "OR" && docKind !== "CERT") || compactId.length !== 32 || nonce.length !== 16) {
    return false;
  }
  const secret = getEnv().QR_SIGNING_SECRET;
  const expectedSig = createHmac("sha256", secret)
    .update(`${docKind}.${compactId}.${nonce}`)
    .digest("base64url")
    .slice(0, 22);
  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  return a.length === b.length && timingSafeEqual(a, b);
}
