import { NextRequest } from "next/server";
import { getDb } from "@/db";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { getPaymentGateway } from "@/lib/payments";
import { processVerifiedPaymentWebhook } from "@/lib/payments/webhook-handler";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  try {
    const { provider } = await context.params;
    const requestedProvider = provider.toLowerCase();
    if (requestedProvider !== getEnv().PAYMENT_PROVIDER) {
      throw new HttpError(403, `Payment provider webhook '${requestedProvider}' is not enabled`);
    }
    const rawBody = await req.text();
    const gateway = getPaymentGateway(requestedProvider);
    if (gateway.provider !== requestedProvider) {
      throw new HttpError(400, "Provider mismatch");
    }
    const event = gateway.verifyAndParseWebhook(rawBody, req.headers);
    const result = await getDb().transaction((tx) => processVerifiedPaymentWebhook(tx, event));
    return jsonOk({ ok: true, ...result });
  } catch (err) {
    return jsonError(err);
  }
}
