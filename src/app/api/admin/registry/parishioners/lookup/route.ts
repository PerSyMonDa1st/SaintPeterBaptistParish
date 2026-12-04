import { NextRequest } from "next/server";
import { and, asc, eq, ilike, notInArray, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { ministryMemberships, parishioners } from "@/db/schema/facilities-registry";
import { hasCapability, requireStaffUser } from "@/lib/auth/rbac";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { isValidUuid } from "@/lib/time-slots";

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, "\\$&");
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireStaffUser(req);
    const canReadAll = hasCapability(user.role, "registry:read");
    const canOwn = hasCapability(user.role, "registry:own_ministry");

    if (!canReadAll && !(canOwn && user.ministryId)) {
      throw new HttpError(403, "Role not permitted to look up parishioners");
    }

    const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
    const rawExclude = req.nextUrl.searchParams.get("excludeMinistryId")?.trim() ?? "";
    if (rawExclude && !isValidUuid(rawExclude)) {
      throw new HttpError(400, "Invalid excludeMinistryId");
    }

    const excludeMinistryId = canReadAll ? (rawExclude || null) : user.ministryId;
    const db = getDb();

    const conditions: SQL[] = [eq(parishioners.isActive, true)];
    if (q) {
      const pattern = `%${escapeLike(q)}%`;
      const searchCond = or(
        ilike(parishioners.firstName, pattern),
        ilike(parishioners.lastName, pattern),
        sql`(${parishioners.firstName} || ' ' || ${parishioners.lastName}) ILIKE ${pattern}`,
        sql`(${parishioners.lastName} || ', ' || ${parishioners.firstName}) ILIKE ${pattern}`
      );
      if (searchCond) conditions.push(searchCond);
    }

    if (excludeMinistryId) {
      const existingMems = await db
        .select({ parishionerId: ministryMemberships.parishionerId })
        .from(ministryMemberships)
        .where(eq(ministryMemberships.ministryId, excludeMinistryId));
      const excludedIds = existingMems.map((m) => m.parishionerId);
      if (excludedIds.length > 0) {
        conditions.push(notInArray(parishioners.id, excludedIds));
      }
    }

    const rows = await db
      .select({
        id: parishioners.id,
        firstName: parishioners.firstName,
        lastName: parishioners.lastName,
      })
      .from(parishioners)
      .where(and(...conditions))
      .orderBy(asc(parishioners.lastName), asc(parishioners.firstName))
      .limit(200);

    return jsonOk({ parishioners: rows });
  } catch (err) {
    return jsonError(err);
  }
}
