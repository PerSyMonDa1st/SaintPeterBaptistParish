import { NextRequest } from "next/server";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { lookupVerificationToken } from "@/lib/verify-lookup";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const result = await lookupVerificationToken(decodeURIComponent(token));
    if (!result) {
      throw new HttpError(404, "Document not found");
    }
    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
