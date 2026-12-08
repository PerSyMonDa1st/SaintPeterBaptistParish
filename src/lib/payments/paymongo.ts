import { createHmac, timingSafeEqual } from "node:crypto";
import { getEnv } from "@/lib/env";
import { HttpError } from "@/lib/http";
import type {
  CheckoutSessionRequest,
  CheckoutSessionResult,
  OnlinePaymentMethod,
  PaymentGateway,
  VerifiedWebhookEvent,
} from "./types";

function mapPaymongoChannel(method: OnlinePaymentMethod): string {
  switch (method) {
    case "GCASH":
      return "PAYMONGO_GCASH";
    case "MAYA":
      return "PAYMONGO_MAYA";
    case "QRPH":
      return "PAYMONGO_QRPH";
    case "CARD":
      return "PAYMONGO_CARD";
  }
}

function mapPaymongoMethodType(method: OnlinePaymentMethod): string {
  switch (method) {
    case "GCASH":
      return "gcash";
    case "MAYA":
      return "paymaya";
    case "QRPH":
      return "qrph";
    case "CARD":
      return "card";
  }
}

export class PayMongoAdapter implements PaymentGateway {
  readonly provider = "paymongo" as const;

  async createCheckoutSession(input: CheckoutSessionRequest): Promise<CheckoutSessionResult> {
    const env = getEnv();
    const secret = env.PAYMONGO_SECRET_KEY?.trim();
    if (!secret || secret.includes("replace")) {
      if (env.NODE_ENV === "production" && process.env.ALLOW_INSECURE_DEV_DEFAULTS !== "true") {
        throw new HttpError(503, "Online payment gateway is not configured for production.");
      }
      // Deterministic local/test fallback when PayMongo keys are not configured
      const ref = `pm_test_${input.donationId}`;
      return {
        externalPaymentRef: ref,
        checkoutUrl: `${input.successUrl}?mockRef=${encodeURIComponent(ref)}`,
        channel: mapPaymongoChannel(input.paymentMethod),
      };
    }

    const auth = Buffer.from(`${secret}:`).toString("base64");
    const res = await fetch("https://api.paymongo.com/v1/checkout_sessions", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        data: {
          attributes: {
            send_email_receipt: false,
            show_description: true,
            show_line_items: true,
            description: input.description,
            billing: {
              name: input.donorName,
              ...(input.donorEmail ? { email: input.donorEmail } : {}),
            },
            line_items: [
              {
                currency: "PHP",
                amount: input.amountCentavos,
                name: input.description,
                quantity: 1,
              },
            ],
            payment_method_types: [mapPaymongoMethodType(input.paymentMethod)],
            reference_number: input.trackingCode,
            metadata: { donationId: input.donationId, trackingCode: input.trackingCode },
            success_url: input.successUrl,
            cancel_url: input.cancelUrl,
          },
        },
      }),
    });

    if (!res.ok) {
      let detail = "";
      try {
        const errJson = (await res.json()) as { errors?: Array<{ detail?: string }> };
        detail = errJson.errors?.[0]?.detail ? `: ${errJson.errors[0].detail}` : "";
      } catch {
        // Ignore non-JSON error bodies
      }
      throw new HttpError(
        res.status >= 400 && res.status < 500 ? 400 : 502,
        `PayMongo checkout error (${res.status})${detail}`
      );
    }

    const json = (await res.json()) as {
      data: { id: string; attributes: { checkout_url: string } };
    };
    return {
      externalPaymentRef: json.data.id,
      checkoutUrl: json.data.attributes.checkout_url,
      channel: mapPaymongoChannel(input.paymentMethod),
    };
  }

  verifyAndParseWebhook(rawBody: string, headers: Headers): VerifiedWebhookEvent {
    const sigHeader = headers.get("paymongo-signature");
    const env = getEnv();
    const secret = env.PAYMONGO_WEBHOOK_SECRET?.trim();
    if (!secret || !sigHeader) {
      throw new HttpError(401, "Missing PayMongo webhook signature or secret");
    }
    if (
      env.NODE_ENV === "production" &&
      process.env.ALLOW_INSECURE_DEV_DEFAULTS !== "true" &&
      /replace/i.test(secret)
    ) {
      throw new HttpError(503, "PayMongo webhook secret is not configured for production.");
    }

    const parts = Object.fromEntries(
      sigHeader.split(",").map((kv) => {
        const idx = kv.indexOf("=");
        return idx === -1 ? [kv.trim(), ""] : [kv.slice(0, idx).trim(), kv.slice(idx + 1).trim()];
      })
    );
    const timestamp = parts.t;
    const isLiveKey = Boolean(env.PAYMONGO_SECRET_KEY?.trim().startsWith("sk_live_"));
    const providedSig = isLiveKey ? parts.li || parts.te : parts.te || parts.li;
    if (!timestamp || !providedSig) {
      throw new HttpError(401, "Malformed PayMongo-Signature header");
    }

    const expectedSig = createHmac("sha256", secret)
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");

    const a = Buffer.from(providedSig, "utf8");
    const b = Buffer.from(expectedSig, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new HttpError(401, "Invalid PayMongo webhook signature");
    }

    const parsed = JSON.parse(rawBody) as {
      data: {
        id: string;
        attributes: {
          type: string;
          data?: {
            id?: string;
            attributes?: {
              amount?: number;
              payments?: Array<{ attributes?: { amount?: number } }>;
              metadata?: { donationId?: string };
            };
          };
        };
      };
    };

    const rawAmount =
      parsed.data.attributes.data?.attributes?.amount ??
      parsed.data.attributes.data?.attributes?.payments?.[0]?.attributes?.amount;
    const amountCentavos =
      typeof rawAmount === "number" && Number.isSafeInteger(rawAmount) && rawAmount > 0
        ? rawAmount
        : undefined;

    const eventType = parsed.data.attributes.type;
    return {
      provider: "paymongo",
      providerEventId: parsed.data.id,
      eventType,
      donationId: parsed.data.attributes.data?.attributes?.metadata?.donationId,
      externalPaymentRef: parsed.data.attributes.data?.id,
      ...(amountCentavos !== undefined ? { amountCentavos } : {}),
      paid: eventType === "checkout_session.payment.paid" || eventType === "payment.paid",
      rawPayload: parsed as unknown as Record<string, unknown>,
    };
  }
}
