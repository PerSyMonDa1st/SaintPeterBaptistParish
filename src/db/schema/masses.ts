import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  bigint,
  smallint,
  date,
  time,
  timestamp,
} from "drizzle-orm/pg-core";
import { nodeOriginEnum } from "./common";
import { staffUsers } from "./auth";
import { donations } from "./finance";

export const massSchedules = pgTable("mass_schedules", {
  id: uuid("id").primaryKey(),
  title: varchar("title", { length: 120 }).notNull(),
  dayOfWeek: smallint("day_of_week"),
  specialDate: date("special_date"),
  startTimePht: time("start_time_pht").notNull(),
  language: varchar("language", { length: 40 }).notNull().default("Tagalog"),
  isLivestreamed: boolean("is_livestreamed").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  originNode: nodeOriginEnum("origin_node").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const massIntentions = pgTable("mass_intentions", {
  id: uuid("id").primaryKey(),
  trackingCode: varchar("tracking_code", { length: 32 }).notNull().unique(),
  massScheduleId: uuid("mass_schedule_id").references(() => massSchedules.id),
  targetMassDate: date("target_mass_date").notNull(),
  targetMassTime: time("target_mass_time").notNull(),
  intentionType: varchar("intention_type", { length: 24 }).notNull(),
  offeredFor: text("offered_for").notNull(),
  requestedByName: varchar("requested_by_name", { length: 160 }).notNull(),
  requestedByEmail: varchar("requested_by_email", { length: 255 }),
  stipendCentavos: bigint("stipend_centavos", { mode: "number" }).notNull().default(0),
  paymentStatus: varchar("payment_status", { length: 24 }).notNull().default("NOT_REQUIRED"),
  donationId: uuid("donation_id").references(() => donations.id),
  status: varchar("status", { length: 24 }).notNull(),
  approvedBy: uuid("approved_by").references(() => staffUsers.id),
  originNode: nodeOriginEnum("origin_node").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const livestreamSessions = pgTable("livestream_sessions", {
  id: uuid("id").primaryKey(),
  title: varchar("title", { length: 160 }).notNull(),
  platform: varchar("platform", { length: 16 }).notNull(),
  sourceUrl: text("source_url").notNull(),
  embedUrl: text("embed_url").notNull(),
  massScheduleId: uuid("mass_schedule_id").references(() => massSchedules.id),
  scheduledStartAt: timestamp("scheduled_start_at", { withTimezone: true }).notNull(),
  status: varchar("status", { length: 16 }).notNull(),
  celebrantName: varchar("celebrant_name", { length: 160 }),
  publishedBy: uuid("published_by")
    .notNull()
    .references(() => staffUsers.id),
  originNode: nodeOriginEnum("origin_node").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
