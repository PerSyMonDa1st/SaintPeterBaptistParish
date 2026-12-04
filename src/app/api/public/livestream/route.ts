import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { livestreamSessions } from "@/db/schema/masses";
import { jsonError, jsonOk } from "@/lib/http";

export async function GET() {
  try {
    const db = getDb();
    const [liveRows, scheduledRows, archivedRows] = await Promise.all([
      db
        .select()
        .from(livestreamSessions)
        .where(eq(livestreamSessions.status, "LIVE"))
        .orderBy(desc(livestreamSessions.scheduledStartAt))
        .limit(1),
      db
        .select()
        .from(livestreamSessions)
        .where(eq(livestreamSessions.status, "SCHEDULED"))
        .orderBy(asc(livestreamSessions.scheduledStartAt))
        .limit(5),
      db
        .select()
        .from(livestreamSessions)
        .where(eq(livestreamSessions.status, "ARCHIVED"))
        .orderBy(desc(livestreamSessions.scheduledStartAt))
        .limit(20),
    ]);

    return jsonOk({
      liveNow: liveRows[0] ?? null,
      scheduled: scheduledRows,
      archived: archivedRows,
    });
  } catch (err) {
    return jsonError(err);
  }
}
