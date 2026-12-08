import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { donations, funds } from "@/db/schema/finance";
import { getEnv } from "@/lib/env";
import { MAX_CENTAVOS } from "@/lib/finance/centavos";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import { getPaymentGateway } from "@/lib/payments";
import { emitOutboxEvent } from "@/lib/sync/outbox";

const checkoutSchema = z.object({
  fundId: z.string().uuid(),
  pledgeId: z.string().uuid().nullable().optional(),
  donorName: z.string().trim().min(1).max(160),
  donorEmail: z.string().email().nullable().optional(),
  donorPhone: z.string().trim().max(40).nullable().optional(),
  isAnonymous: z.boolean().optional().default(false),
  amountCentavos: z.number().int().min(100).max(MAX_CENTAVOS),
  paymentMethod: z.enum(["GCASH", "MAYA", "QRPH", "CARD"]),
  notes: z.string().max(500).nullable().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = checkoutSchema.parse(await req.json());
    const db = getDb();
    const env = getEnv();

    const fundRows = await db
      .select()
      .from(funds)
      .where(and(eq(funds.id, body.fundId), eq(funds.isActive, true), eq(funds.isPublicGivingEnabled, true)))
      .limit(1);
    const fund = fundRows[0];
    if (!fund) {
      throw new HttpError(404, "Selected parish fund was not found or is inactive");
    }

    const donationId = uuidv7();
    const trackingCode = generateTrackingCode();
    const gateway = getPaymentGateway();
    const session = await gateway.createCheckoutSession({
      donationId,
      trackingCode,
      amountCentavos: body.amountCentavos,
      description: `${fund.name} Donation (${trackingCode})`,
      donorName: body.isAnonymous ? "Anonymous" : body.donorName,
      donorEmail: body.donorEmail ?? null,
      paymentMethod: body.paymentMethod,
      successUrl: `${env.APP_BASE_URL}/track?code=${encodeURIComponent(trackingCode)}`,
      cancelUrl: `${env.APP_BASE_URL}/give?cancelled=1`,
    });

    const now = new Date();
    const record = {
      id: donationId,
      trackingCode,
      fundId: fund.id,
      pledgeId: body.pledgeId ?? null,
      parishionerId: null,
      donorName: body.isAnonymous ? "Anonymous" : body.donorName,
      donorEmail: body.donorEmail ?? null,
      donorPhone: body.donorPhone ?? null,
      isAnonymous: body.isAnonymous,
      amountCentavos: body.amountCentavos,
      channel: session.channel,
      status: "PENDING_PAYMENT",
      externalPaymentRef: session.externalPaymentRef,
      proofAttachmentId: null,
      verifiedBy: null,
      verifiedAt: null,
      notes: body.notes ?? null,
      originNode: env.NODE_ORIGIN,
      updatedAt: now,
      createdAt: now,
    };

    await db.transaction(async (tx) => {
      await tx.insert(donations).values(record);
      await emitOutboxEvent(tx, {
        entityType: "donations",
        entityId: donationId,
        operation: "APPEND",
        originNode: env.NODE_ORIGIN,
        payload: {
          ...record,
          updatedAt: now.toISOString(),
          createdAt: now.toISOString(),
        },
      });
    });

    return jsonOk(
      {
        donationId,
        trackingCode,
        checkoutUrl: session.checkoutUrl,
        status: "PENDING_PAYMENT",
      },
      201
    );
  } catch (err) {
    return jsonError(err);
  }
}
