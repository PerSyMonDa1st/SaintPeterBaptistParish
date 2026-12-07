import { NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { getEnv } from "@/lib/env";
import { jsonError, jsonOk } from "@/lib/http";
import { claimPaymentByReference } from "@/lib/payments/settlement";
import { safeRevalidatePaths } from "@/lib/revalidate";

const claimSchema = z.object({
  referenceNo: z.string().trim().min(6, "Enter the MariBank / InstaPay reference number").max(128),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ trackingCode: string }> }
) {
  try {
    const { trackingCode } = await context.params;
    const body = claimSchema.parse(await req.json());
    const env = getEnv();

    const result = await getDb().transaction(async (tx) => {
      return claimPaymentByReference(tx, {
        trackingCode,
        referenceNo: body.referenceNo,
        originNode: env.NODE_ORIGIN,
      });
    });

    safeRevalidatePaths(["/give", "/masses", "/admin", "/admin/giving", "/admin/masses"]);

    return jsonOk({ ok: true, ...result });
  } catch (err) {
    return jsonError(err);
  }
}
