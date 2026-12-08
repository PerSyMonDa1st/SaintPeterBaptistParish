export type OnlinePaymentMethod = "GCASH" | "MAYA" | "QRPH" | "CARD";

export interface CheckoutSessionRequest {
  donationId: string;
  trackingCode: string;
  amountCentavos: number;
  description: string;
  donorName: string;
  donorEmail?: string | null;
  paymentMethod: OnlinePaymentMethod;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutSessionResult {
  externalPaymentRef: string;
  checkoutUrl: string;
  channel: string;
}

export interface VerifiedWebhookEvent {
  provider: "paymongo" | "xendit";
  providerEventId: string;
  eventType: string;
  donationId?: string;
  externalPaymentRef?: string;
  amountCentavos?: number;
  paid: boolean;
  rawPayload: Record<string, unknown>;
}

export interface PaymentGateway {
  readonly provider: "paymongo" | "xendit";
  createCheckoutSession(input: CheckoutSessionRequest): Promise<CheckoutSessionResult>;
  verifyAndParseWebhook(rawBody: string, headers: Headers): VerifiedWebhookEvent;
}
