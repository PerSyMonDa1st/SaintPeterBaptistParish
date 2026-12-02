import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { massSchedules } from "@/db/schema/masses";
import { jsonError, jsonOk } from "@/lib/http";

export async function GET() {
  try {
    const rows = await getDb()
      .select()
      .from(massSchedules)
      .where(eq(massSchedules.isActive, true))
      .orderBy(asc(massSchedules.dayOfWeek), asc(massSchedules.startTimePht));
    return jsonOk({ schedules: rows });
  } catch (err) {
    return jsonError(err);
  }
}
