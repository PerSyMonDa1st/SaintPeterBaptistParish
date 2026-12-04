import { pgTable, uuid, varchar, text, integer, char, timestamp, jsonb, smallint } from "drizzle-orm/pg-core";
import { nodeOriginEnum } from "./common";

export const documentAttachments = pgTable("document_attachments", {
  id: uuid("id").primaryKey(),
  ownerEntityType: varchar("owner_entity_type", { length: 64 }).notNull(),
  ownerEntityId: uuid("owner_entity_id").notNull(),
  documentLabel: varchar("document_label", { length: 80 }).notNull(),
  sensitivity: varchar("sensitivity", { length: 16 }).notNull(),
  storageKey: text("storage_key").notNull().unique(),
  originalFilename: varchar("original_filename", { length: 255 }).notNull(),
  mimeType: varchar("mime_type", { length: 80 }).notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  sha256Hex: char("sha256_hex", { length: 64 }).notNull(),
  wrappedDek: text("wrapped_dek"),
  encryptionIv: text("encryption_iv"),
  encryptionTag: text("encryption_tag"),
  localSyncedAt: timestamp("local_synced_at", { withTimezone: true }),
  cloudSyncedAt: timestamp("cloud_synced_at", { withTimezone: true }),
  originNode: nodeOriginEnum("origin_node").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notificationOutbox = pgTable("notification_outbox", {
  id: uuid("id").primaryKey(),
  dedupeKey: varchar("dedupe_key", { length: 160 }).notNull().unique(),
  channel: varchar("channel", { length: 16 }).notNull().default("EMAIL"),
  recipient: varchar("recipient", { length: 255 }).notNull(),
  templateName: varchar("template_name", { length: 64 }).notNull(),
  templateVars: jsonb("template_vars").notNull(),
  status: varchar("status", { length: 24 }).notNull().default("PENDING"),
  attemptCount: smallint("attempt_count").notNull().default(0),
  providerMessageId: varchar("provider_message_id", { length: 160 }),
  lastError: text("last_error"),
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  originNode: nodeOriginEnum("origin_node").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
