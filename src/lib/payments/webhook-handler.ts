import { eq } from "drizzle-orm";
import type { DbTx } from "@/db";
import { donations, paymentWebhookEvents } from "@/db/schema/finance";
import { getEnv } from "@/lib/env";
import { uuidv7 } from "@/lib/ids";
import type { VerifiedWebhookEvent } from "@/lib/payments";
import { confirmPaidDonation, mapChannelToPaymentMethod } from "@/lib/payments/settlement";

export function channelMatchesPaymentProvider(
  channel: string,
  provider: VerifiedWebhookEvent["provider"]
): boolean {
  if (provider === "paymongo") return channel.startsWith("PAYMONGO_");
  if (provider === "xendit") return channel === "XENDIT";
  return false;
}

export async function processVerifiedPaymentWebhook(
  tx: DbTx,
  event: VerifiedWebhookEvent
): Promise<{ duplicate: boolean; orNumber?: string }> {
  const inserted = await tx
    .insert(paymentWebhookEvents)
    .values({
      id: uuidv7(),
      provider: event.provider,
      providerEventId: event.providerEventId,
      eventType: event.eventType,
      payload: event.rawPayload,
    })
    .onConflictDoNothing({
      target: [paymentWebhookEvents.provider, paymentWebhookEvents.providerEventId],
    })
    .returning({ id: paymentWebhookEvents.id });

  if (!inserted[0]) {
    return { duplicate: true };
  }

  if (!event.paid) {
    return { duplicate: false };
  }

  const donationRows = event.donationId
    ? await tx
        .select({
          id: donations.id,
          channel: donations.channel,
          amountCentavos: donations.amountCentavos,
        })
        .from(donations)
        .where(eq(donations.id, event.donationId))
        .limit(1)
    : event.externalPaymentRef
      ? await tx
          .select({
            id: donations.id,
            channel: donations.channel,
            amountCentavos: donations.amountCentavos,
          })
          .from(donations)
          .where(eq(donations.externalPaymentRef, event.externalPaymentRef))
          .limit(1)
      : [];

  const target = donationRows[0];
  if (!target) {
    return { duplicate: false };
  }
  if (!channelMatchesPaymentProvider(target.channel, event.provider)) {
    return { duplicate: false };
  }
  if (event.amountCentavos !== undefined && event.amountCentavos !== target.amountCentavos) {
    return { duplicate: false };
  }

  const confirmed = await confirmPaidDonation(tx, {
    donationId: target.id,
    externalPaymentRef: event.externalPaymentRef ?? null,
    paymentMethod: mapChannelToPaymentMethod(target.channel),
    originNode: getEnv().NODE_ORIGIN,
  });

  if (confirmed.outcome !== "confirmed") {
    return { duplicate: false };
  }

  return { duplicate: false, orNumber: confirmed.orNumber };
}
