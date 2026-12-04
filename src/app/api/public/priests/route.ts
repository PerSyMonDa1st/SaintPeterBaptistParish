import { getDb } from "@/db";
import { parishPriests } from "@/db/schema/priests";
import { jsonError, jsonOk } from "@/lib/http";
import { sortPriestsByPrecedence } from "@/lib/staff-identity";

export async function GET() {
  try {
    const rows = await getDb()
      .select({
        id: parishPriests.id,
        honorific: parishPriests.honorific,
        fullName: parishPriests.fullName,
        clergyRole: parishPriests.clergyRole,
        assignmentStatus: parishPriests.assignmentStatus,
        termStart: parishPriests.termStart,
        termEnd: parishPriests.termEnd,
        ordinationYear: parishPriests.ordinationYear,
        portraitUrl: parishPriests.portraitUrl,
        bio: parishPriests.bio,
        motto: parishPriests.motto,
        sortOrder: parishPriests.sortOrder,
        updatedAt: parishPriests.updatedAt,
        createdAt: parishPriests.createdAt,
      })
      .from(parishPriests);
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
