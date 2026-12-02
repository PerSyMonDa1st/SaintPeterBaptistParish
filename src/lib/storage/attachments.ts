import { eq } from "drizzle-orm";
import type { DbTx } from "@/db";
import { documentAttachments } from "@/db/schema/documents-notifications";
import type { NodeOrigin } from "@/db/schema/common";
import { getEnv } from "@/lib/env";
import { HttpError } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import {
  decryptBufferEnvelope,
  detectAllowedMimeFromMagicBytes,
  encryptBufferEnvelope,
  getMaxAttachmentBytes,
  sha256Hex,
} from "./crypto";
import { getObjectBytes, putObjectBytes } from "./s3";

export type AttachmentOwnerType = "SACRAMENTAL_REQUEST" | "DONATION_PROOF" | "EXPENSE_VOUCHER";
export type AttachmentSensitivity = "CONFIDENTIAL" | "STANDARD";

export interface StoreAttachmentInput {
  ownerEntityType: AttachmentOwnerType;
  ownerEntityId: string;
  documentLabel: string;
  sensitivity: AttachmentSensitivity;
  file: File;
  originNode?: NodeOrigin;
}

export async function validateAndStoreAttachment(
  tx: DbTx,
  input: StoreAttachmentInput
): Promise<{ id: string; storageKey: string; mimeType: string }> {
  if (input.file.size <= 0) {
    throw new HttpError(400, "Uploaded file is empty.");
  }
  const maxBytes = getMaxAttachmentBytes();
  if (input.file.size > maxBytes) {
    throw new HttpError(400, `File exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB.`);
  }

  const rawBuffer = Buffer.from(await input.file.arrayBuffer());
  const detectedMime = detectAllowedMimeFromMagicBytes(rawBuffer);
  if (!detectedMime) {
    throw new HttpError(400, "Unsupported file format. Only JPEG, PNG, WebP, and PDF files are allowed.");
  }

  const id = uuidv7();
  const originNode = input.originNode ?? getEnv().NODE_ORIGIN;
  const safeName = (input.file.name || "upload").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
  const storageKey = `${input.ownerEntityType.toLowerCase()}/${input.ownerEntityId}/${id}${
    input.sensitivity === "CONFIDENTIAL" ? ".enc" : ""
  }`;

  let bytesToStore: Buffer = rawBuffer;
  let wrappedDek: string | null = null;
  let encryptionIv: string | null = null;
  let encryptionTag: string | null = null;
  let digest = sha256Hex(rawBuffer);

  if (input.sensitivity === "CONFIDENTIAL") {
    const encrypted = encryptBufferEnvelope(rawBuffer);
    bytesToStore = encrypted.ciphertext;
    wrappedDek = encrypted.wrappedDek;
    encryptionIv = encrypted.encryptionIv;
    encryptionTag = encrypted.encryptionTag;
    digest = encrypted.sha256Hex;
  }

  await putObjectBytes(
    storageKey,
    bytesToStore,
    input.sensitivity === "CONFIDENTIAL" ? "application/octet-stream" : detectedMime
  );

  const now = new Date();
  const row = {
    id,
    ownerEntityType: input.ownerEntityType,
    ownerEntityId: input.ownerEntityId,
    documentLabel: input.documentLabel,
    sensitivity: input.sensitivity,
    storageKey,
    originalFilename: safeName,
    mimeType: detectedMime,
    sizeBytes: rawBuffer.length,
    sha256Hex: digest,
    wrappedDek,
    encryptionIv,
    encryptionTag,
    localSyncedAt: originNode === "local" ? now : null,
    cloudSyncedAt: originNode === "cloud" ? now : null,
    originNode,
    createdAt: now,
  };

  await tx.insert(documentAttachments).values(row);

  await emitOutboxEvent(tx, {
    entityType: "document_attachments",
    entityId: id,
    operation: "APPEND",
    originNode,
    payload: {
      ...row,
      localSyncedAt: row.localSyncedAt?.toISOString() ?? null,
      cloudSyncedAt: row.cloudSyncedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    },
  });

  return { id, storageKey, mimeType: detectedMime };
}

export async function readDecryptedAttachment(
  db: DbTx,
  attachmentId: string
): Promise<{ buffer: Buffer; mimeType: string; filename: string; sensitivity: string }> {
  const rows = await db
    .select()
    .from(documentAttachments)
    .where(eq(documentAttachments.id, attachmentId))
    .limit(1);
  const att = rows[0];
  if (!att) {
    throw new HttpError(404, "Attachment not found");
  }

  const stored = await getObjectBytes(att.storageKey);
  if (att.sensitivity === "CONFIDENTIAL") {
    if (!att.wrappedDek || !att.encryptionIv || !att.encryptionTag) {
      throw new HttpError(500, "Corrupt encryption metadata on confidential attachment");
    }
    const plaintext = decryptBufferEnvelope(
      stored,
      att.wrappedDek,
      att.encryptionIv,
      att.encryptionTag
    );
    return {
      buffer: plaintext,
      mimeType: att.mimeType,
      filename: att.originalFilename,
      sensitivity: att.sensitivity,
    };
  }

  return {
    buffer: stored,
    mimeType: att.mimeType,
    filename: att.originalFilename,
    sensitivity: att.sensitivity,
  };
}
