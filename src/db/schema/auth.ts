import { pgTable, uuid, varchar, text, boolean, timestamp, jsonb } from "drizzle-orm/pg-core";
import { nodeOriginEnum, staffRoleEnum } from "./common";
import { ministries } from "./base-lookup";

export const staffUsers = pgTable("staff_users", {
  id: uuid("id").primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  fullName: varchar("full_name", { length: 160 }).notNull(),
  honorific: varchar("honorific", { length: 32 }),
  titleLabel: varchar("title_label", { length: 80 }),
  passwordHash: text("password_hash").notNull(),
  role: staffRoleEnum("role").notNull(),
  ministryId: uuid("ministry_id").references(() => ministries.id),
  isActive: boolean("is_active").notNull().default(true),
  originNode: nodeOriginEnum("origin_node").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const staffSessions = pgTable("staff_sessions", {
  id: varchar("id", { length: 128 }).primaryKey(),
  staffUserId: uuid("staff_user_id")
    .notNull()
    .references(() => staffUsers.id),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ipAddress: varchar("ip_address", { length: 64 }),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").primaryKey(),
  actorId: uuid("actor_id").references(() => staffUsers.id),
  actorRole: varchar("actor_role", { length: 32 }).notNull(),
  originNode: nodeOriginEnum("origin_node").notNull(),
  action: varchar("action", { length: 80 }).notNull(),
  entityType: varchar("entity_type", { length: 64 }).notNull(),
  entityId: uuid("entity_id").notNull(),
  beforeState: jsonb("before_state"),
  afterState: jsonb("after_state"),
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
