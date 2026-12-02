import { NextRequest } from "next/server";
import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { notificationOutbox } from "@/db/schema/documents-notifications";
import { writeAuditLog } from "@/lib/audit";
import { hasCapability, requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { processNotificationOutboxOnce } from "@/worker/notification-worker";

const VALID_STATUSES = new Set(["PENDING", "SENDING", "SENT", "FAILED_PERMANENT"]);

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, "\\$&");
}

function parseLimit(raw: string | null): number {
  if (raw === null || raw.trim() === "") return 50;
  if (!/^\d+$/.test(raw.trim())) {
    throw new HttpError(400, "Invalid limit parameter.");
  }
  const n = Number(raw.trim());
  if (!Number.isInteger(n) || n < 1 || n > 200) {
    throw new HttpError(400, "limit must be between 1 and 200.");
  }
  return n;
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "sync:read");
    const sp = req.nextUrl.searchParams;
    const statusParam = sp.get("status")?.trim() ?? "";
    const q = sp.get("q")?.trim() ?? "";
    const limit = parseLimit(sp.get("limit"));

    if (statusParam && statusParam !== "ALL" && !VALID_STATUSES.has(statusParam)) {
      throw new HttpError(400, "Invalid notification status filter.");
    }

    const conditions: SQL[] = [];
    if (statusParam && statusParam !== "ALL") {
      conditions.push(eq(notificationOutbox.status, statusParam));
    }
    if (q) {
      const pattern = `%${escapeLike(q)}%`;
      const searchCond = or(
        ilike(notificationOutbox.recipient, pattern),
        ilike(notificationOutbox.templateName, pattern),
        ilike(notificationOutbox.lastError, pattern),
        ilike(notificationOutbox.dedupeKey, pattern)
      );
      if (searchCond) conditions.push(searchCond);
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const db = getDb();

    const [rows, statusCounts] = await Promise.all([
      db
        .select()
        .from(notificationOutbox)
        .where(whereClause)
        .orderBy(desc(notificationOutbox.createdAt))
        .limit(limit),
      db
        .select({
          status: notificationOutbox.status,
          count: sql<number>`count(*)::int`,
        })
        .from(notificationOutbox)
        .groupBy(notificationOutbox.status),
    ]);

    const counts = {
      pending: 0,
      sending: 0,
      sent: 0,
      failedPermanent: 0,
      total: 0,
    };

    for (const row of statusCounts) {
      const n = Number(row.count ?? 0);
      counts.total += n;
      if (row.status === "PENDING") counts.pending = n;
      else if (row.status === "SENDING") counts.sending = n;
      else if (row.status === "SENT") counts.sent = n;
      else if (row.status === "FAILED_PERMANENT") counts.failedPermanent = n;
    }

    return jsonOk({
      notifications: rows,
      counts,
      canRetry: hasCapability(user.role, "sync:trigger"),
    });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "sync:trigger");
    const result = await processNotificationOutboxOnce(20);
    await writeAuditLog(getDb(), {
      actorId: user.id,
      actorRole: user.role,
      action: "NOTIFICATION_OUTBOX_PROCESSED",
      entityType: "notification_outbox",
      entityId: user.id,
      afterState: result,
      originNode: getEnv().NODE_ORIGIN,
    });
    return jsonOk({ ok: true, ...result });
  } catch (err) {
    return jsonError(err);
  }
}
