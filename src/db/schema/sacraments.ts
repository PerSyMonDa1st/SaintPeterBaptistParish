import {
  pgTable,
  uuid,
  varchar,
  text,
  bigint,
  integer,
  date,
  timestamp,
  jsonb,
  unique,
} from "drizzle-orm/pg-core";
import { nodeOriginEnum, tstzrange } from "./common";
import { staffUsers } from "./auth";
import { facilities } from "./base-lookup";
import { officialReceipts } from "./finance";

export const sacramentalRequests = pgTable("sacramental_requests", {
  id: uuid("id").primaryKey(),
  trackingCode: varchar("tracking_code", { length: 32 }).notNull().unique(),
  requestKind: varchar("request_kind", { length: 24 }).notNull(),
  sacramentType: varchar("sacrament_type", { length: 24 }).notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  applicantName: varchar("applicant_name", { length: 160 }).notNull(),
  applicantEmail: varchar("applicant_email", { length: 255 }),
  applicantPhone: varchar("applicant_phone", { length: 40 }).notNull(),
  subjectDetails: jsonb("subject_details").$type<Record<string, unknown>>().notNull(),
  preferredSlot: tstzrange("preferred_slot"),
  confirmedSlot: tstzrange("confirmed_slot"),
  venueId: uuid("venue_id").references(() => facilities.id),
  celebrantId: uuid("celebrant_id").references(() => staffUsers.id),
  stipendCentavos: bigint("stipend_centavos", { mode: "number" }).notNull().default(0),
  officialReceiptId: uuid("official_receipt_id").references(() => officialReceipts.id),
  staffNotes: text("staff_notes"),
  publicStatusNote: text("public_status_note"),
  reviewedBy: uuid("reviewed_by").references(() => staffUsers.id),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  version: integer("version").notNull().default(1),
  originNode: nodeOriginEnum("origin_node").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sacramentalRegisters = pgTable(
  "sacramental_registers",
  {
    id: uuid("id").primaryKey(),
    sacramentType: varchar("sacrament_type", { length: 24 }).notNull(),
    bookNumber: varchar("book_number", { length: 32 }).notNull(),
    pageNumber: varchar("page_number", { length: 32 }).notNull(),
    lineNumber: varchar("line_number", { length: 32 }).notNull(),
    sacramentDate: date("sacrament_date").notNull(),
    subjectFullName: varchar("subject_full_name", { length: 200 }).notNull(),
    secondaryFullName: varchar("secondary_full_name", { length: 200 }),
    celebrantName: varchar("celebrant_name", { length: 160 }).notNull(),
    canonicalData: jsonb("canonical_data").$type<Record<string, unknown>>().notNull(),
    requestId: uuid("request_id").references(() => sacramentalRequests.id),
    parishionerId: uuid("parishioner_id"),
    recordedBy: uuid("recorded_by")
      .notNull()
      .references(() => staffUsers.id),
    originNode: nodeOriginEnum("origin_node").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("uq_sacramental_register_coords").on(
      t.sacramentType,
      t.bookNumber,
      t.pageNumber,
      t.lineNumber
    ),
  ]
);

export const sacramentalCertificates = pgTable("sacramental_certificates", {
  id: uuid("id").primaryKey(),
  certificateNumber: varchar("certificate_number", { length: 40 }).notNull().unique(),
  verificationToken: varchar("verification_token", { length: 96 }).notNull().unique(),
  registerId: uuid("register_id")
    .notNull()
    .references(() => sacramentalRegisters.id),
  purpose: varchar("purpose", { length: 160 }).notNull(),
  issuedBy: uuid("issued_by")
    .notNull()
    .references(() => staffUsers.id),
  issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
  status: varchar("status", { length: 16 }).notNull().default("VALID"),
  revokedBy: uuid("revoked_by").references(() => staffUsers.id),
  revokedReason: text("revoked_reason"),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  originNode: nodeOriginEnum("origin_node").notNull(),
});
