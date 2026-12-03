import { pgTable, uuid, varchar, text, integer, smallint, timestamp } from "drizzle-orm/pg-core";
import { staffUsers } from "./auth";
import { nodeOriginEnum } from "./common";

export type ClergyRole =
  | "PARISH_PRIEST"
  | "PAROCHIAL_VICAR"
  | "PARISH_ADMINISTRATOR"
  | "RESIDENT_PRIEST"
  | "GUEST_PRIEST";

export type PriestAssignmentStatus = "CURRENT" | "PAST";

export const parishPriests = pgTable("parish_priests", {
  id: uuid("id").primaryKey(),
  honorific: varchar("honorific", { length: 32 }).notNull().default("Rev. Fr."),
  fullName: varchar("full_name", { length: 160 }).notNull(),
  clergyRole: varchar("clergy_role", { length: 40 }).$type<ClergyRole>().notNull(),
  assignmentStatus: varchar("assignment_status", { length: 16 })
    .$type<PriestAssignmentStatus>()
    .notNull()
    .default("CURRENT"),
  termStart: varchar("term_start", { length: 32 }).notNull(),
  termEnd: varchar("term_end", { length: 32 }),
  ordinationYear: smallint("ordination_year"),
  portraitUrl: varchar("portrait_url", { length: 255 }),
  bio: text("bio"),
  motto: varchar("motto", { length: 200 }),
  sortOrder: integer("sort_order").notNull().default(0),
  staffUserId: uuid("staff_user_id").references(() => staffUsers.id, { onDelete: "set null" }),
  originNode: nodeOriginEnum("origin_node").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
