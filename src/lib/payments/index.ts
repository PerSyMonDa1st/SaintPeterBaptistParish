import { getEnv } from "@/lib/env";
import { HttpError } from "@/lib/http";
import { PayMongoAdapter } from "./paymongo";
import type { PaymentGateway } from "./types";
import { XenditAdapter } from "./xendit";

export type { OnlinePaymentMethod, PaymentGateway, VerifiedWebhookEvent } from "./types";

export function getPaymentGateway(provider?: string): PaymentGateway {
  const target = (provider ?? getEnv().PAYMENT_PROVIDER).toLowerCase();
  if (target === "paymongo") return new PayMongoAdapter();
  if (target === "xendit") return new XenditAdapter();
  throw new HttpError(400, `Unsupported payment provider: ${target}`);
}
