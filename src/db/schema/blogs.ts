import { pgTable, uuid, varchar, text, timestamp } from "drizzle-orm/pg-core";
import { staffUsers } from "./auth";
import { nodeOriginEnum } from "./common";

export const blogPosts = pgTable("blog_posts", {
  id: uuid("id").primaryKey(),
  slug: varchar("slug", { length: 160 }).notNull().unique(),
  title: varchar("title", { length: 200 }).notNull(),
  category: varchar("category", { length: 32 }).notNull(),
  excerpt: text("excerpt").notNull(),
  content: text("content").notNull(),
  coverImage: varchar("cover_image", { length: 255 }),
  authorName: varchar("author_name", { length: 120 }).notNull(),
  status: varchar("status", { length: 16 }).notNull().default("PUBLISHED"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  authorId: uuid("author_id").references(() => staffUsers.id),
  originNode: nodeOriginEnum("origin_node").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
