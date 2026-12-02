import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { funds } from "@/db/schema/finance";
import { jsonError, jsonOk } from "@/lib/http";

export async function GET() {
  try {
    const rows = await getDb()
      .select({
        id: funds.id,
        code: funds.code,
        name: funds.name,
        description: funds.description,
      })
      .from(funds)
      .where(and(eq(funds.isActive, true), eq(funds.isPublicGivingEnabled, true)))
      .orderBy(asc(funds.name));
    return jsonOk({ funds: rows });
  } catch (err) {
    return jsonError(err);
  }
}
