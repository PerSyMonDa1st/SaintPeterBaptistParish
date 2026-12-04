import { NextRequest } from "next/server";
import { and, desc, eq, gte, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { auditLogs, staffUsers } from "@/db/schema/auth";
import { hasCapability, requireStaffUser } from "@/lib/auth/rbac";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { phtDateBoundaryToUtc } from "@/lib/time";
import { isValidCalendarDate } from "@/lib/time-slots";

const FINANCE_ENTITY_TYPES = [
  "donations",
  "official_receipts",
  "ledger_entries",
  "mass_offertory_counts",
  "funds",
  "pledges",
] as const;

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, "\\$&");
}

function parseIntParam(raw: string | null, fallback: number, min: number, max: number, name: string): number {
  if (raw === null || raw.trim() === "") return fallback;
  if (!/^-?\d+$/.test(raw.trim())) {
    throw new HttpError(400, `Invalid ${name} parameter.`);
  }
  const parsed = Number(raw.trim());
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new HttpError(400, `${name} must be between ${min} and ${max}.`);
  }
  return parsed;
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireStaffUser(req);
    const canAll = hasCapability(user.role, "audit:all");
    const canFinance = hasCapability(user.role, "audit:finance");
    if (!canAll && !canFinance) {
      throw new HttpError(403, "Role not permitted to view audit logs");
    }

    const sp = req.nextUrl.searchParams;
    const q = sp.get("q")?.trim() ?? "";
    const entityType = sp.get("entityType")?.trim() ?? "";
    const originNode = sp.get("originNode")?.trim() ?? "";
    const fromDate = sp.get("fromDate")?.trim() ?? "";
    const toDate = sp.get("toDate")?.trim() ?? "";

    if (originNode && originNode !== "cloud" && originNode !== "local") {
      throw new HttpError(400, "Invalid originNode filter.");
    }
    if (fromDate && !isValidCalendarDate(fromDate)) {
      throw new HttpError(400, "Invalid fromDate filter. Use YYYY-MM-DD.");
    }
    if (toDate && !isValidCalendarDate(toDate)) {
      throw new HttpError(400, "Invalid toDate filter. Use YYYY-MM-DD.");
    }
    if (fromDate && toDate && fromDate > toDate) {
      throw new HttpError(400, "fromDate must be on or before toDate.");
    }

    const limit = parseIntParam(sp.get("limit"), 50, 1, 200, "limit");
    const offset = parseIntParam(sp.get("offset"), 0, 0, 1_000_000, "offset");

    const db = getDb();

    const scopeCondition: SQL | undefined = canAll
      ? undefined
      : inArray(auditLogs.entityType, [...FINANCE_ENTITY_TYPES]);

    if (!canAll && entityType && !(FINANCE_ENTITY_TYPES as readonly string[]).includes(entityType)) {
      return jsonOk({
        logs: [],
        total: 0,
        limit,
        offset,
        entityTypes: [...FINANCE_ENTITY_TYPES],
        canViewAll: false,
      });
    }

    const conditions: SQL[] = [];
    if (scopeCondition) conditions.push(scopeCondition);
    if (entityType) conditions.push(eq(auditLogs.entityType, entityType));
    if (originNode) conditions.push(eq(auditLogs.originNode, originNode as "cloud" | "local"));
    if (fromDate) conditions.push(gte(auditLogs.createdAt, phtDateBoundaryToUtc(fromDate, "start")));
    if (toDate) conditions.push(lte(auditLogs.createdAt, phtDateBoundaryToUtc(toDate, "end")));
    if (q) {
      const pattern = `%${escapeLike(q)}%`;
      const searchCond = or(
        ilike(auditLogs.action, pattern),
        ilike(auditLogs.entityType, pattern),
        ilike(auditLogs.reason, pattern),
        ilike(auditLogs.actorRole, pattern),
        sql`${auditLogs.entityId}::text ILIKE ${pattern}`,
        sql`${auditLogs.beforeState}::text ILIKE ${pattern}`,
        sql`${auditLogs.afterState}::text ILIKE ${pattern}`,
        ilike(staffUsers.fullName, pattern),
        ilike(staffUsers.email, pattern)
      );
      if (searchCond) conditions.push(searchCond);
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, totalRows, entityTypeRows] = await Promise.all([
      db
        .select({
          id: auditLogs.id,
          actorId: auditLogs.actorId,
          actorRole: auditLogs.actorRole,
          actorName: staffUsers.fullName,
          actorHonorific: staffUsers.honorific,
          actorEmail: staffUsers.email,
          originNode: auditLogs.originNode,
          action: auditLogs.action,
          entityType: auditLogs.entityType,
          entityId: auditLogs.entityId,
          beforeState: auditLogs.beforeState,
          afterState: auditLogs.afterState,
          reason: auditLogs.reason,
          createdAt: auditLogs.createdAt,
        })
        .from(auditLogs)
        .leftJoin(staffUsers, eq(auditLogs.actorId, staffUsers.id))
        .where(whereClause)
        .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
        .limit(limit)
        .offset(offset),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(auditLogs)
        .leftJoin(staffUsers, eq(auditLogs.actorId, staffUsers.id))
        .where(whereClause),
      canAll
        ? db
            .selectDistinct({ entityType: auditLogs.entityType })
            .from(auditLogs)
            .orderBy(auditLogs.entityType)
        : Promise.resolve(FINANCE_ENTITY_TYPES.map((t) => ({ entityType: t }))),
    ]);

    return jsonOk({
      logs: rows,
      total: Number(totalRows[0]?.total ?? 0),
      limit,
      offset,
      entityTypes: entityTypeRows.map((r) => r.entityType),
      canViewAll: canAll,
    });
  } catch (err) {
    return jsonError(err);
  }
}
