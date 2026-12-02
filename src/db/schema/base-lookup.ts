import { pgTable, uuid, varchar, text, boolean, bigint, integer, timestamp } from "drizzle-orm/pg-core";
import { nodeOriginEnum } from "./common";

export const ministries = pgTable("ministries", {
  id: uuid("id").primaryKey(),
  name: varchar("name", { length: 120 }).notNull().unique(),
  category: varchar("category", { length: 32 }).notNull(),
  description: text("description"),
  isActive: boolean("is_active").notNull().default(true),
  originNode: nodeOriginEnum("origin_node").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const facilities = pgTable("facilities", {
  id: uuid("id").primaryKey(),
  name: varchar("name", { length: 120 }).notNull().unique(),
  capacity: integer("capacity"),
  suggestedFeeCentavos: bigint("suggested_fee_centavos", { mode: "number" }).notNull().default(0),
  isPublicBookable: boolean("is_public_bookable").notNull().default(true),
  isActive: boolean("is_active").notNull().default(true),
  originNode: nodeOriginEnum("origin_node").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
