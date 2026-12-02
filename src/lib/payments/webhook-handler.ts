import { eq } from "drizzle-orm";
import type { DbTx } from "@/db";
import { donations, funds, paymentWebhookEvents } from "@/db/schema/finance";
import { getEnv } from "@/lib/env";
import { formatPhp } from "@/lib/finance/centavos";
import { postLedgerEntry } from "@/lib/finance/ledger";
import { issueOfficialReceipt, type ReceiptPaymentMethod } from "@/lib/finance/receipts";
import { uuidv7 } from "@/lib/ids";
import { enqueueNotification } from "@/lib/notifications/enqueue";
import type { VerifiedWebhookEvent } from "@/lib/payments";
import { emitOutboxEvent } from "@/lib/sync/outbox";

function mapChannelToPaymentMethod(channel: string): ReceiptPaymentMethod {
  if (channel.includes("GCASH")) return "GCASH";
  if (channel.includes("MAYA")) return "MAYA";
  if (channel.includes("QRPH")) return "QRPH";
  if (channel.includes("CARD")) return "CARD";
  return "CARD";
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
    ? await tx.select().from(donations).where(eq(donations.id, event.donationId)).limit(1)
    : event.externalPaymentRef
      ? await tx
          .select()
          .from(donations)
          .where(eq(donations.externalPaymentRef, event.externalPaymentRef))
          .limit(1)
      : [];

  const donation = donationRows[0];
  if (!donation || donation.status === "CONFIRMED") {
    return { duplicate: false };
  }

  const originNode = getEnv().NODE_ORIGIN;
  const now = new Date();

  await tx
    .update(donations)
    .set({
      status: "CONFIRMED",
      verifiedAt: now,
      updatedAt: now,
    })
    .where(eq(donations.id, donation.id));

  await emitOutboxEvent(tx, {
    entityType: "donations",
    entityId: donation.id,
    operation: "STATE_TRANSITION",
    originNode,
    payload: {
      ...donation,
      status: "CONFIRMED",
      verifiedAt: now.toISOString(),
      updatedAt: now.toISOString(),
      createdAt: donation.createdAt.toISOString(),
    },
  });

  const receipt = await issueOfficialReceipt(tx, {
    sourceType: "DONATION",
    sourceId: donation.id,
    fundId: donation.fundId,
    payerName: donation.donorName,
    amountCentavos: donation.amountCentavos,
    paymentMethod: mapChannelToPaymentMethod(donation.channel),
    issuedBy: null,
    originNode,
  });

  await postLedgerEntry(tx, {
    entryType: "INCOME",
    category: "DONATION",
    fundId: donation.fundId,
    paymentChannel: donation.channel,
    amountCentavos: donation.amountCentavos,
    referenceType: "OFFICIAL_RECEIPT",
    referenceId: receipt.id,
    description: `Online donation ${receipt.orNumber} (${donation.donorName})`,
    recordedBy: null,
    originNode,
  });

  const fundRows = await tx.select().from(funds).where(eq(funds.id, donation.fundId)).limit(1);

  await enqueueNotification(tx, {
    recipient: donation.donorEmail,
    templateName: "DONATION_RECEIPT",
    entityId: donation.id,
    eventVersion: "confirmed",
    templateVars: {
      orNumber: receipt.orNumber,
      amountFormatted: formatPhp(donation.amountCentavos),
      fundName: fundRows[0]?.name ?? "Parish Fund",
      trackingCode: donation.trackingCode,
    },
    originNode,
  });

  return { duplicate: false, orNumber: receipt.orNumber };
}
