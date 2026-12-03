import { getDb } from "@/db";
import { parishPriests } from "@/db/schema/priests";
import { jsonError, jsonOk } from "@/lib/http";
import { sortPriestsByPrecedence } from "@/lib/staff-identity";

export async function GET() {
  try {
    const rows = await getDb().select().from(parishPriests);
    const current = sortPriestsByPrecedence(
      rows.filter((p) => p.assignmentStatus === "CURRENT")
    );
    const past = sortPriestsByPrecedence(
      rows.filter((p) => p.assignmentStatus === "PAST")
    );

    return jsonOk({ current, past });
  } catch (err) {
    return jsonError(err);
  }
}
