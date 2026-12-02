import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { donations, funds } from "@/db/schema/finance";
import { massIntentions } from "@/db/schema/masses";
import { getEnv } from "@/lib/env";
import { jsonError, jsonOk } from "@/lib/http";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import { enqueueNotification } from "@/lib/notifications/enqueue";
import { getPaymentGateway } from "@/lib/payments";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import "@/lib/masses/sync-applier";

const intentionSchema = z.object({
  massScheduleId: z.string().uuid().nullable().optional(),
  targetMassDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  targetMassTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  intentionType: z.enum(["THANKSGIVING", "SOUL", "PETITION", "HEALING", "BIRTHDAY", "ANNIVERSARY"]),
  offeredFor: z.string().trim().min(2).max(500),
  requestedByName: z.string().trim().min(2).max(160),
  requestedByEmail: z.string().email().nullable().optional(),
  stipendCentavos: z.number().int().nonnegative().default(0),
  paymentMethod: z.enum(["GCASH", "MAYA", "QRPH", "CARD"]).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = intentionSchema.parse(await req.json());
    const db = getDb();
    const env = getEnv();

    const intentionId = uuidv7();
    const trackingCode = generateTrackingCode();
    const now = new Date();
    let checkoutUrl: string | undefined;
    let donationId: string | null = null;

    if (body.stipendCentavos > 0 && body.paymentMethod) {
      const stipendFund = (
        await db
          .select()
          .from(funds)
          .where(and(eq(funds.code, "STIPEND"), eq(funds.isActive, true)))
          .limit(1)
      )[0];
      const fallbackFund = stipendFund
        ? stipendFund
        : (await db.select().from(funds).where(eq(funds.isActive, true)).limit(1))[0];

      if (fallbackFund) {
        donationId = uuidv7();
        const gw = getPaymentGateway();
        const session = await gw.createCheckoutSession({
          donationId,
          trackingCode,
          amountCentavos: body.stipendCentavos,
          description: `Mass Intention Stipend (${trackingCode})`,
          donorName: body.requestedByName,
          donorEmail: body.requestedByEmail ?? null,
          paymentMethod: body.paymentMethod,
          successUrl: `${env.APP_BASE_URL}/track?code=${encodeURIComponent(trackingCode)}`,
          cancelUrl: `${env.APP_BASE_URL}/masses`,
        });
        checkoutUrl = session.checkoutUrl;

        await db.transaction(async (tx) => {
          const dRow = {
            id: donationId!,
            trackingCode: generateTrackingCode("STIP"),
            fundId: fallbackFund.id,
            donorName: body.requestedByName,
            donorEmail: body.requestedByEmail ?? null,
            amountCentavos: body.stipendCentavos,
            channel: session.channel,
            status: "PENDING_PAYMENT",
            externalPaymentRef: session.externalPaymentRef,
            originNode: env.NODE_ORIGIN,
            updatedAt: now,
            createdAt: now,
          };
          await tx.insert(donations).values(dRow);
          await emitOutboxEvent(tx, {
            entityType: "donations",
            entityId: donationId!,
            operation: "APPEND",
            originNode: env.NODE_ORIGIN,
            payload: { ...dRow, updatedAt: now.toISOString(), createdAt: now.toISOString() },
          });
        });
      }
    }

    const row = {
      id: intentionId,
      trackingCode,
      massScheduleId: body.massScheduleId ?? null,
      targetMassDate: body.targetMassDate,
      targetMassTime: body.targetMassTime.length === 5 ? `${body.targetMassTime}:00` : body.targetMassTime,
      intentionType: body.intentionType,
      offeredFor: body.offeredFor,
      requestedByName: body.requestedByName,
      requestedByEmail: body.requestedByEmail ?? null,
      stipendCentavos: body.stipendCentavos,
      donationId,
      status: "PENDING_APPROVAL",
      approvedBy: null,
      originNode: env.NODE_ORIGIN,
      updatedAt: now,
      createdAt: now,
    };

    await db.transaction(async (tx) => {
      await tx.insert(massIntentions).values(row);
      await emitOutboxEvent(tx, {
        entityType: "mass_intentions",
        entityId: intentionId,
        operation: "APPEND",
        originNode: env.NODE_ORIGIN,
        payload: { ...row, updatedAt: now.toISOString(), createdAt: now.toISOString() },
      });
      await enqueueNotification(tx, {
        recipient: body.requestedByEmail,
        templateName: "BOOKING_SUBMITTED",
        entityId: intentionId,
        eventVersion: "v1",
        templateVars: {
          title: `Mass Intention (${body.intentionType})`,
          trackingCode,
        },
        originNode: env.NODE_ORIGIN,
      });
    });

    return jsonOk(
      {
        intentionId,
        trackingCode,
        status: "PENDING_APPROVAL",
        ...(checkoutUrl ? { checkoutUrl } : {}),
      },
      201
    );
  } catch (err) {
    return jsonError(err);
  }
}
