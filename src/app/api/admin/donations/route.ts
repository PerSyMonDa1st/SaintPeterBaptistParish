import { NextRequest } from "next/server";
import { getDb } from "@/db";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { listEnrichedDonations } from "@/lib/finance/donations";
import { jsonError, jsonOk } from "@/lib/http";

export async function GET(req: NextRequest) {
  try {
    await requireStaffCapability(req, "giving:read");
    const rows = await listEnrichedDonations(getDb());
    return jsonOk({ donations: rows });
  } catch (err) {
    return jsonError(err);
  }
}
