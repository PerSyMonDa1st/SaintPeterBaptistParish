import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { getEnv } from "@/lib/env";

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Returns the effective max upload size in bytes.
 * Vercel Serverless Functions cap request bodies at 4.5 MB, so default to 4 MB there
 * unless explicitly overridden via MAX_ATTACHMENT_MB.
 */
export function getMaxAttachmentBytes(): number {
  const configuredMb = getEnv().MAX_ATTACHMENT_MB;
  if (configuredMb !== undefined) {
    return configuredMb * 1024 * 1024;
  }
  if (Boolean(process.env.VERCEL)) {
    return 4 * 1024 * 1024;
  }
  return MAX_ATTACHMENT_BYTES;
}

export const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

/** Detects MIME type strictly from file magic bytes, rejecting spoofing. */
export function detectAllowedMimeFromMagicBytes(buf: Buffer): AllowedMimeType | null {
  if (buf.length < 12) return null;
  // PDF: %PDF-
  if (buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) {
    return "application/pdf";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export function sha256Hex(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

function getKek(): Buffer {
  return Buffer.from(getEnv().FILE_ENCRYPTION_KEY, "hex");
}

export interface EnvelopeEncryptedPayload {
  ciphertext: Buffer;
  wrappedDek: string;
  encryptionIv: string;
  encryptionTag: string;
  sha256Hex: string;
}

/** Envelope-encrypts plaintext bytes with a random 256-bit DEK wrapped by FILE_ENCRYPTION_KEY (AES-256-GCM). */
export function encryptBufferEnvelope(plaintext: Buffer): EnvelopeEncryptedPayload {
  const kek = getKek();
  const dek = randomBytes(32);
  const dataIv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", dek, dataIv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const dataTag = cipher.getAuthTag();

  const wrapIv = randomBytes(12);
  const wrapCipher = createCipheriv("aes-256-gcm", kek, wrapIv);
  const wrappedDekBytes = Buffer.concat([wrapCipher.update(dek), wrapCipher.final()]);
  const wrapTag = wrapCipher.getAuthTag();

  const packedWrappedDek = Buffer.concat([wrapIv, wrapTag, wrappedDekBytes]).toString("base64");

  return {
    ciphertext,
    wrappedDek: packedWrappedDek,
    encryptionIv: dataIv.toString("base64"),
    encryptionTag: dataTag.toString("base64"),
    sha256Hex: sha256Hex(ciphertext),
  };
}

/** Decrypts an envelope-encrypted buffer using FILE_ENCRYPTION_KEY. */
export function decryptBufferEnvelope(
  ciphertext: Buffer,
  wrappedDek: string,
  encryptionIv: string,
  encryptionTag: string
): Buffer {
  const kek = getKek();
  const packed = Buffer.from(wrappedDek, "base64");
  const wrapIv = packed.subarray(0, 12);
  const wrapTag = packed.subarray(12, 28);
  const encryptedDek = packed.subarray(28);

  const unwrapDecipher = createDecipheriv("aes-256-gcm", kek, wrapIv);
  unwrapDecipher.setAuthTag(wrapTag);
  const dek = Buffer.concat([unwrapDecipher.update(encryptedDek), unwrapDecipher.final()]);

  const dataDecipher = createDecipheriv(
    "aes-256-gcm",
    dek,
    Buffer.from(encryptionIv, "base64")
  );
  dataDecipher.setAuthTag(Buffer.from(encryptionTag, "base64"));
  return Buffer.concat([dataDecipher.update(ciphertext), dataDecipher.final()]);
}
