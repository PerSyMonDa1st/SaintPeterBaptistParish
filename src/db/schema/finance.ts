import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  bigint,
  integer,
  smallint,
  date,
  timestamp,
  jsonb,
  primaryKey,
  unique,
} from "drizzle-orm/pg-core";
import { nodeOriginEnum } from "./common";
import { staffUsers } from "./auth";
import { documentAttachments } from "./documents-notifications";

export const funds = pgTable("funds", {
  id: uuid("id").primaryKey(),
  code: varchar("code", { length: 32 }).notNull().unique(),
  name: varchar("name", { length: 120 }).notNull(),
  description: text("description"),
  goalCentavos: bigint("goal_centavos", { mode: "number" }),
  isPublicGivingEnabled: boolean("is_public_giving_enabled").notNull().default(true),
  isActive: boolean("is_active").notNull().default(true),
  originNode: nodeOriginEnum("origin_node").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const pledges = pgTable("pledges", {
  id: uuid("id").primaryKey(),
  trackingCode: varchar("tracking_code", { length: 32 }).notNull().unique(),
  parishionerId: uuid("parishioner_id"),
  donorName: varchar("donor_name", { length: 160 }).notNull(),
  donorEmail: varchar("donor_email", { length: 255 }),
  donorPhone: varchar("donor_phone", { length: 40 }),
  fundId: uuid("fund_id")
    .notNull()
    .references(() => funds.id),
  amountCentavos: bigint("amount_centavos", { mode: "number" }).notNull(),
  frequency: varchar("frequency", { length: 24 }).notNull(),
  status: varchar("status", { length: 24 }).notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date"),
  originNode: nodeOriginEnum("origin_node").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const donations = pgTable("donations", {
  id: uuid("id").primaryKey(),
  trackingCode: varchar("tracking_code", { length: 32 }).notNull().unique(),
  fundId: uuid("fund_id")
    .notNull()
    .references(() => funds.id),
  pledgeId: uuid("pledge_id").references(() => pledges.id),
  parishionerId: uuid("parishioner_id"),
  donorName: varchar("donor_name", { length: 160 }).notNull(),
  donorEmail: varchar("donor_email", { length: 255 }),
  donorPhone: varchar("donor_phone", { length: 40 }),
  isAnonymous: boolean("is_anonymous").notNull().default(false),
  baseAmountCentavos: bigint("base_amount_centavos", { mode: "number" }),
  amountCentavos: bigint("amount_centavos", { mode: "number" }).notNull(),
  channel: varchar("channel", { length: 32 }).notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  idempotencyKey: varchar("idempotency_key", { length: 64 }),
  externalPaymentRef: varchar("external_payment_ref", { length: 128 }),
  proofAttachmentId: uuid("proof_attachment_id").references(() => documentAttachments.id),
  verifiedBy: uuid("verified_by").references(() => staffUsers.id),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  notes: text("notes"),
  originNode: nodeOriginEnum("origin_node").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const paymentWebhookEvents = pgTable(
  "payment_webhook_events",
  {
    id: uuid("id").primaryKey(),
    provider: varchar("provider", { length: 32 }).notNull(),
    providerEventId: varchar("provider_event_id", { length: 128 }).notNull(),
    eventType: varchar("event_type", { length: 80 }).notNull(),
    payload: jsonb("payload").notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("uq_webhook_provider_event").on(t.provider, t.providerEventId)]
);

export const massOffertoryCounts = pgTable("mass_offertory_counts", {
  id: uuid("id").primaryKey(),
  massScheduleId: uuid("mass_schedule_id"),
  massDate: date("mass_date").notNull(),
  massTimeLabel: varchar("mass_time_label", { length: 40 }).notNull(),
  fundId: uuid("fund_id")
    .notNull()
    .references(() => funds.id),
  denominations: jsonb("denominations").$type<Record<string, number>>().notNull(),
  totalCentavos: bigint("total_centavos", { mode: "number" }).notNull(),
  countedBy: uuid("counted_by")
    .notNull()
    .references(() => staffUsers.id),
  witnessName: varchar("witness_name", { length: 160 }).notNull(),
  depositReference: varchar("deposit_reference", { length: 128 }),
  status: varchar("status", { length: 24 }).notNull().default("RECORDED"),
  originNode: nodeOriginEnum("origin_node").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const documentSequences = pgTable(
  "document_sequences",
  {
    sequenceType: varchar("sequence_type", { length: 16 }).notNull(),
    originNode: nodeOriginEnum("origin_node").notNull(),
    fiscalYear: smallint("fiscal_year").notNull(),
    lastNumber: integer("last_number").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.sequenceType, t.originNode, t.fiscalYear] })]
);

export const officialReceipts = pgTable("official_receipts", {
  id: uuid("id").primaryKey(),
  orNumber: varchar("or_number", { length: 32 }).notNull().unique(),
  originNode: nodeOriginEnum("origin_node").notNull(),
  verificationToken: varchar("verification_token", { length: 96 }).notNull().unique(),
  sourceType: varchar("source_type", { length: 32 }).notNull(),
  sourceId: uuid("source_id").notNull(),
  fundId: uuid("fund_id")
    .notNull()
    .references(() => funds.id),
  payerName: varchar("payer_name", { length: 160 }).notNull(),
  amountCentavos: bigint("amount_centavos", { mode: "number" }).notNull(),
  paymentMethod: varchar("payment_method", { length: 32 }).notNull(),
  issuedBy: uuid("issued_by").references(() => staffUsers.id),
  issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
  status: varchar("status", { length: 16 }).notNull().default("ISSUED"),
});

export const receiptVoids = pgTable("receipt_voids", {
  id: uuid("id").primaryKey(),
  officialReceiptId: uuid("official_receipt_id")
    .notNull()
    .unique()
    .references(() => officialReceipts.id),
  voidedBy: uuid("voided_by")
    .notNull()
    .references(() => staffUsers.id),
  reason: text("reason").notNull(),
  originNode: nodeOriginEnum("origin_node").notNull(),
  voidedAt: timestamp("voided_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ledgerEntries = pgTable("ledger_entries", {
  id: uuid("id").primaryKey(),
  entryDate: date("entry_date").notNull(),
  entryType: varchar("entry_type", { length: 24 }).notNull(),
  category: varchar("category", { length: 48 }).notNull(),
  fundId: uuid("fund_id")
    .notNull()
    .references(() => funds.id),
  paymentChannel: varchar("payment_channel", { length: 32 }).notNull(),
  amountCentavos: bigint("amount_centavos", { mode: "number" }).notNull(),
  referenceType: varchar("reference_type", { length: 32 }),
  referenceId: uuid("reference_id"),
  description: text("description").notNull(),
  recordedBy: uuid("recorded_by").references(() => staffUsers.id),
  originNode: nodeOriginEnum("origin_node").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const inboundBankCredits = pgTable(
  "inbound_bank_credits",
  {
    id: uuid("id").primaryKey(),
    provider: varchar("provider", { length: 24 }).notNull(),
    referenceNo: varchar("reference_no", { length: 128 }).notNull(),
    emailMessageId: varchar("email_message_id", { length: 255 }).notNull().unique(),
    amountCentavos: bigint("amount_centavos", { mode: "number" }).notNull(),
    sourceBank: varchar("source_bank", { length: 120 }),
    accountLast4: varchar("account_last4", { length: 8 }),
    transactionAt: timestamp("transaction_at", { withTimezone: true }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    status: varchar("status", { length: 24 }).notNull().default("UNMATCHED"),
    matchedDonationId: uuid("matched_donation_id").references(() => donations.id),
    matchedAt: timestamp("matched_at", { withTimezone: true }),
    matchMethod: varchar("match_method", { length: 24 }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [unique("uq_inbound_bank_credit_ref").on(t.provider, t.referenceNo)]
);
