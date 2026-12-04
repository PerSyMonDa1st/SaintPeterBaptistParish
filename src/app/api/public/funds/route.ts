import { getDb } from "@/db";
import { getPublicFundsWithProgress } from "@/lib/finance/public-funds";
import { jsonError, jsonOk } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getPublicFundsWithProgress(getDb());
    const res = jsonOk(data);
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (err) {
    return jsonError(err);
  }
}
