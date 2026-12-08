import { timingSafeEqual } from "node:crypto";
import { getEnv } from "@/lib/env";
import { HttpError } from "@/lib/http";
import type {
  CheckoutSessionRequest,
  CheckoutSessionResult,
  PaymentGateway,
  VerifiedWebhookEvent,
} from "./types";

export class XenditAdapter implements PaymentGateway {
  readonly provider = "xendit" as const;

  async createCheckoutSession(input: CheckoutSessionRequest): Promise<CheckoutSessionResult> {
    const env = getEnv();
    const secret = env.XENDIT_SECRET_KEY?.trim();
    if (!secret || secret.includes("replace")) {
      if (env.NODE_ENV === "production" && process.env.ALLOW_INSECURE_DEV_DEFAULTS !== "true") {
        throw new HttpError(503, "Online payment gateway is not configured for production.");
      }
      const ref = `xnd_test_${input.donationId}`;
      return {
        externalPaymentRef: ref,
        checkoutUrl: `${input.successUrl}?mockRef=${encodeURIComponent(ref)}`,
        channel: "XENDIT",
      };
    }

    const auth = Buffer.from(`${secret}:`).toString("base64");
    const res = await fetch("https://api.xendit.co/v2/invoices", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        external_id: input.donationId,
        amount: input.amountCentavos / 100,
        currency: "PHP",
        description: input.description,
        payer_email: input.donorEmail ?? undefined,
        success_redirect_url: input.successUrl,
        failure_redirect_url: input.cancelUrl,
      }),
    });

    if (!res.ok) {
      throw new HttpError(502, `Xendit invoice error (${res.status})`);
    }
    const json = (await res.json()) as { id: string; invoice_url: string };
    return {
      externalPaymentRef: json.id,
      checkoutUrl: json.invoice_url,
      channel: "XENDIT",
    };
  }

  verifyAndParseWebhook(rawBody: string, headers: Headers): VerifiedWebhookEvent {
    const token = headers.get("x-callback-token");
    const env = getEnv();
    const expected = env.XENDIT_WEBHOOK_TOKEN?.trim();
    if (!expected || !token) {
      throw new HttpError(401, "Missing Xendit webhook callback token");
    }
    if (
      env.NODE_ENV === "production" &&
      process.env.ALLOW_INSECURE_DEV_DEFAULTS !== "true" &&
      /replace/i.test(expected)
    ) {
      throw new HttpError(503, "Xendit webhook token is not configured for production.");
    }
    const a = Buffer.from(token);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new HttpError(401, "Invalid Xendit webhook callback token");
    }

    const parsed = JSON.parse(rawBody) as {
      id: string;
      external_id?: string;
      status?: string;
      paid_amount?: number;
      amount?: number;
    };
    const rawPesos = parsed.paid_amount ?? parsed.amount;
    const amountCentavos =
      typeof rawPesos === "number" && Number.isFinite(rawPesos) && rawPesos > 0
        ? Math.round(rawPesos * 100)
        : undefined;
    return {
      provider: "xendit",
      providerEventId: parsed.id,
      eventType: `invoice.${String(parsed.status ?? "unknown").toLowerCase()}`,
      donationId: parsed.external_id,
      externalPaymentRef: parsed.id,
      ...(amountCentavos !== undefined ? { amountCentavos } : {}),
      paid: parsed.status === "PAID" || parsed.status === "SETTLED",
      rawPayload: parsed as unknown as Record<string, unknown>,
    };
  }
}
