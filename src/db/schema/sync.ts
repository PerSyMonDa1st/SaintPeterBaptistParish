import {
  pgTable,
  bigserial,
  uuid,
  varchar,
  integer,
  jsonb,
  timestamp,
  bigint,
  text,
  primaryKey,
} from "drizzle-orm/pg-core";
import { nodeOriginEnum } from "./common";
import { staffUsers } from "./auth";

export const syncOutbox = pgTable("sync_outbox", {
  seqId: bigserial("seq_id", { mode: "number" }).primaryKey(),
  eventId: uuid("event_id").notNull().unique(),
  originNode: nodeOriginEnum("origin_node").notNull(),
  entityType: varchar("entity_type", { length: 64 }).notNull(),
  entityId: uuid("entity_id").notNull(),
  operation: varchar("operation", { length: 32 }).notNull(),
  schemaVersion: integer("schema_version").notNull().default(1),
  payload: jsonb("payload").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const syncInboxApplied = pgTable("sync_inbox_applied", {
  eventId: uuid("event_id").primaryKey(),
  originNode: nodeOriginEnum("origin_node").notNull(),
  appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
});

export const syncCheckpoints = pgTable("sync_checkpoints", {
  peerId: varchar("peer_id", { length: 64 }).primaryKey(),
  lastPushedSeqId: bigint("last_pushed_seq_id", { mode: "number" }).notNull().default(0),
  lastPulledSeqId: bigint("last_pulled_seq_id", { mode: "number" }).notNull().default(0),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  lastError: text("last_error"),
});

export const syncConflicts = pgTable("sync_conflicts", {
  id: uuid("id").primaryKey(),
  entityType: varchar("entity_type", { length: 64 }).notNull(),
  entityId: uuid("entity_id").notNull(),
  localSnapshot: jsonb("local_snapshot").notNull(),
  remoteSnapshot: jsonb("remote_snapshot").notNull(),
  resolutionRule: varchar("resolution_rule", { length: 64 }).notNull(),
  resolvedBy: uuid("resolved_by").references(() => staffUsers.id),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const syncTombstones = pgTable(
  "sync_tombstones",
  {
    entityType: varchar("entity_type", { length: 64 }).notNull(),
    entityId: uuid("entity_id").notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }).notNull().defaultNow(),
    originNode: nodeOriginEnum("origin_node").notNull(),
  },
  (t) => [primaryKey({ columns: [t.entityType, t.entityId] })]
);
