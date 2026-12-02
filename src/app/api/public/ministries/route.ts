import { and, asc, count, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ministries } from "@/db/schema/base-lookup";
import { ministryMemberships } from "@/db/schema/facilities-registry";
import { jsonError, jsonOk } from "@/lib/http";

export async function GET() {
  try {
    const db = getDb();
    const [ministryRows, countRows] = await Promise.all([
      db
        .select({
          id: ministries.id,
          name: ministries.name,
          category: ministries.category,
          description: ministries.description,
        })
        .from(ministries)
        .where(eq(ministries.isActive, true))
        .orderBy(asc(ministries.category), asc(ministries.name)),
      db
        .select({
          ministryId: ministryMemberships.ministryId,
          memberCount: count(),
        })
        .from(ministryMemberships)
        .where(and(eq(ministryMemberships.status, "ACTIVE")))
        .groupBy(ministryMemberships.ministryId),
    ]);

    const countsById = new Map(countRows.map((row) => [row.ministryId, Number(row.memberCount)]));

    return jsonOk({
      ministries: ministryRows.map((m) => ({
        ...m,
        memberCount: countsById.get(m.id) ?? 0,
      })),
    });
  } catch (err) {
    return jsonError(err);
  }
}
