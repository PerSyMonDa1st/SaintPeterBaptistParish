import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  integer,
  date,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import { nodeOriginEnum, tstzrange } from "./common";
import { staffUsers } from "./auth";
import { facilities, ministries } from "./base-lookup";
import { officialReceipts } from "./finance";

export const facilityReservations = pgTable("facility_reservations", {
  id: uuid("id").primaryKey(),
  trackingCode: varchar("tracking_code", { length: 32 }).notNull().unique(),
  facilityId: uuid("facility_id")
    .notNull()
    .references(() => facilities.id),
  ministryId: uuid("ministry_id").references(() => ministries.id),
  requesterName: varchar("requester_name", { length: 160 }).notNull(),
  requesterEmail: varchar("requester_email", { length: 255 }),
  requesterPhone: varchar("requester_phone", { length: 40 }).notNull(),
  purpose: text("purpose").notNull(),
  requestedSlot: tstzrange("requested_slot").notNull(),
  confirmedSlot: tstzrange("confirmed_slot"),
  status: varchar("status", { length: 24 }).notNull(),
  officialReceiptId: uuid("official_receipt_id").references(() => officialReceipts.id),
  reviewedBy: uuid("reviewed_by").references(() => staffUsers.id),
  version: integer("version").notNull().default(1),
  originNode: nodeOriginEnum("origin_node").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const parishEvents = pgTable("parish_events", {
  id: uuid("id").primaryKey(),
  title: varchar("title", { length: 160 }).notNull(),
  description: text("description").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  facilityId: uuid("facility_id").references(() => facilities.id),
  ministryId: uuid("ministry_id").references(() => ministries.id),
  isPublic: boolean("is_public").notNull().default(true),
  publishedBy: uuid("published_by")
    .notNull()
    .references(() => staffUsers.id),
  originNode: nodeOriginEnum("origin_node").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const families = pgTable("families", {
  id: uuid("id").primaryKey(),
  familyName: varchar("family_name", { length: 160 }).notNull(),
  address: text("address"),
  barangayZone: varchar("barangay_zone", { length: 80 }),
  primaryPhone: varchar("primary_phone", { length: 40 }),
  primaryEmail: varchar("primary_email", { length: 255 }),
  notes: text("notes"),
  originNode: nodeOriginEnum("origin_node").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const parishioners = pgTable("parishioners", {
  id: uuid("id").primaryKey(),
  familyId: uuid("family_id").references(() => families.id),
  firstName: varchar("first_name", { length: 80 }).notNull(),
  middleName: varchar("middle_name", { length: 80 }),
  lastName: varchar("last_name", { length: 80 }).notNull(),
  birthDate: date("birth_date"),
  email: varchar("email", { length: 255 }),
  phone: varchar("phone", { length: 40 }),
  householdRole: varchar("household_role", { length: 40 }),
  isActive: boolean("is_active").notNull().default(true),
  originNode: nodeOriginEnum("origin_node").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ministryMemberships = pgTable(
  "ministry_memberships",
  {
    id: uuid("id").primaryKey(),
    ministryId: uuid("ministry_id")
      .notNull()
      .references(() => ministries.id),
    parishionerId: uuid("parishioner_id")
      .notNull()
      .references(() => parishioners.id),
    roleTitle: varchar("role_title", { length: 80 }),
    joinedDate: date("joined_date"),
    status: varchar("status", { length: 16 }).notNull().default("ACTIVE"),
    originNode: nodeOriginEnum("origin_node").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("uq_ministry_parishioner").on(t.ministryId, t.parishionerId)]
);
