import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { donations, funds } from "@/db/schema/finance";
import { massIntentions } from "@/db/schema/masses";
import { getEnv } from "@/lib/env";
import { MAX_CENTAVOS } from "@/lib/finance/centavos";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import { enqueueNotification } from "@/lib/notifications/enqueue";
import { getPaymentGateway } from "@/lib/payments";
import {
  deriveScopedIdempotencyKey,
  generateMariBankQrPresentation,
} from "@/lib/payments/maribank-email";
import {
  expireStaleMariBankSessions,
  insertUniqueMariBankDonation,
} from "@/lib/payments/settlement";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import {
  isValidCalendarDate,
  isValidClockTime,
  phtDateTimeToIso,
  todayPhtDateString,
} from "@/lib/time-slots";
import "@/lib/masses/sync-applier";

const intentionSchema = z.object({
  massScheduleId: z.string().uuid().nullable().optional(),
  targetMassDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(isValidCalendarDate, "Invalid calendar date"),
  targetMassTime: z
    .string()
    .regex(/^\d{2}:\d{2}(:\d{2})?$/)
    .refine(isValidClockTime, "Invalid clock time"),
  intentionType: z.enum(["THANKSGIVING", "SOUL", "PETITION", "HEALING", "BIRTHDAY", "ANNIVERSARY"]),
  offeredFor: z.string().trim().min(2).max(500),
  requestedByName: z.string().trim().min(2).max(160),
  requestedByEmail: z.string().trim().email().max(255).nullable().optional(),
  stipendCentavos: z
    .number()
    .int()
    .nonnegative()
    .max(MAX_CENTAVOS - 200)
    .default(0),
  paymentMethod: z.enum(["MARIBANK_QRPH", "GCASH", "MAYA", "QRPH", "CARD"]).optional(),
  idempotencyKey: z.string().trim().min(16).max(64).nullable().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = intentionSchema.parse(await req.json());
    const db = getDb();
    const env = getEnv();
    const now = new Date();

    if (body.targetMassDate < todayPhtDateString(now)) {
      throw new HttpError(400, "Target Mass date cannot be in the past");
    }

    if (body.stipendCentavos > 0 && env.MASS_INTENTION_CUTOFF_MINUTES > 0) {
      const massIso = phtDateTimeToIso(body.targetMassDate, body.targetMassTime);
      if (!massIso) {
        throw new HttpError(400, "Invalid Mass date or time");
      }
      const massTimeMs = new Date(massIso).getTime();
      if (massTimeMs - now.getTime() < env.MASS_INTENTION_CUTOFF_MINUTES * 60_000) {
        throw new HttpError(
          400,
          `Online Mass intention stipends must be submitted at least ${env.MASS_INTENTION_CUTOFF_MINUTES} minutes before the Mass.`
        );
      }
    }

    const normalizedTime =
      body.targetMassTime.length === 5 ? `${body.targetMassTime}:00` : body.targetMassTime;

    // 1. Paid Mass Intention via MariBank QR Ph (default when stipendCentavos > 0)
    if (body.stipendCentavos > 0 && (!body.paymentMethod || body.paymentMethod === "MARIBANK_QRPH")) {
      const scopedIdempotencyKey = body.idempotencyKey
        ? deriveScopedIdempotencyKey("mass:maribank", body.idempotencyKey, [
            body.massScheduleId ?? null,
            body.targetMassDate,
            normalizedTime,
            body.intentionType,
            body.offeredFor,
            body.requestedByName,
            body.requestedByEmail ?? null,
            body.stipendCentavos,
          ])
        : null;

      if (scopedIdempotencyKey) {
        const [existingDonation] = await db
          .select()
          .from(donations)
          .where(eq(donations.idempotencyKey, scopedIdempotencyKey))
          .limit(1);
        if (existingDonation) {
          const [existingIntention] = await db
            .select()
            .from(massIntentions)
            .where(eq(massIntentions.donationId, existingDonation.id))
            .limit(1);
          if (existingIntention) {
            const isExpiredByTime =
              existingDonation.status === "PENDING_PAYMENT" &&
              existingDonation.expiresAt !== null &&
              existingDonation.expiresAt <= now;
            if (isExpiredByTime) {
              await db.transaction((tx) => expireStaleMariBankSessions(tx, now));
            }
            const effectiveDonationStatus = isExpiredByTime ? "EXPIRED" : existingDonation.status;
            const effectiveIntentionStatus = isExpiredByTime
              ? "CANCELLED"
              : existingIntention.status;
            const effectivePaymentStatus = isExpiredByTime
              ? "EXPIRED"
              : existingIntention.paymentStatus;
            const qr =
              effectiveDonationStatus === "PENDING_PAYMENT"
                ? await generateMariBankQrPresentation(
                    existingDonation.amountCentavos,
                    env.MARIBANK_QRPH_BASE_PAYLOAD
                  )
                : { qrDataUrl: null, qrImageUrl: "/images/maribank-qr.png", isDynamicQr: false };

            return jsonOk(
              {
                intentionId: existingIntention.id,
                trackingCode: existingIntention.trackingCode,
                status: effectiveIntentionStatus,
                paymentStatus: effectivePaymentStatus,
                payment: {
                  donationId: existingDonation.id,
                  baseAmountCentavos:
                    existingDonation.baseAmountCentavos ?? existingDonation.amountCentavos,
                  amountCentavos: existingDonation.amountCentavos,
                  expiresAt: existingDonation.expiresAt
                    ? existingDonation.expiresAt.toISOString()
                    : null,
                  ...qr,
                  accountLast4: env.MARIBANK_ACCOUNT_LAST4,
                },
              },
              200
            );
          }
        }
      }

      const [stipendFund] = await db
        .select()
        .from(funds)
        .where(and(eq(funds.code, "STIPEND"), eq(funds.isActive, true)))
        .limit(1);
      if (!stipendFund) {
        throw new HttpError(409, "Mass stipend fund is currently unavailable");
      }

      const intentionId = uuidv7();
      const trackingCode = generateTrackingCode();
      const donationId = uuidv7();
      const expiresAt = new Date(now.getTime() + env.PAYMENT_SESSION_TTL_MINUTES * 60_000);

      const created = await db.transaction(async (tx) => {
        const donation = await insertUniqueMariBankDonation(tx, {
          id: donationId,
          trackingCode: generateTrackingCode("STIP"),
          fundId: stipendFund.id,
          donorName: body.requestedByName,
          donorEmail: body.requestedByEmail ?? null,
          baseAmountCentavos: body.stipendCentavos,
          idempotencyKey: scopedIdempotencyKey,
          notes: `Mass Intention Stipend (${trackingCode})`,
          originNode: env.NODE_ORIGIN,
          expiresAt,
          now,
        });

        const row = {
          id: intentionId,
          trackingCode,
          massScheduleId: body.massScheduleId ?? null,
          targetMassDate: body.targetMassDate,
          targetMassTime: normalizedTime,
          intentionType: body.intentionType,
          offeredFor: body.offeredFor,
          requestedByName: body.requestedByName,
          requestedByEmail: body.requestedByEmail ?? null,
          stipendCentavos: donation.amountCentavos,
          paymentStatus: "PENDING_PAYMENT",
          donationId: donation.id,
          status: "AWAITING_PAYMENT",
          approvedBy: null,
          originNode: env.NODE_ORIGIN,
          updatedAt: now,
          createdAt: now,
        };

        await tx.insert(massIntentions).values(row);
        await emitOutboxEvent(tx, {
          entityType: "mass_intentions",
          entityId: intentionId,
          operation: "APPEND",
          originNode: env.NODE_ORIGIN,
          payload: { ...row, updatedAt: now.toISOString(), createdAt: now.toISOString() },
        });

        return { donation, row };
      });

      const qr = await generateMariBankQrPresentation(
        created.donation.amountCentavos,
        env.MARIBANK_QRPH_BASE_PAYLOAD
      );

      return jsonOk(
        {
          intentionId,
          trackingCode,
          status: "AWAITING_PAYMENT",
          paymentStatus: "PENDING_PAYMENT",
          payment: {
            donationId: created.donation.id,
            baseAmountCentavos:
              created.donation.baseAmountCentavos ?? created.donation.amountCentavos,
            amountCentavos: created.donation.amountCentavos,
            expiresAt: expiresAt.toISOString(),
            ...qr,
            accountLast4: env.MARIBANK_ACCOUNT_LAST4,
          },
        },
        201
      );
    }

    // 2. Paid Mass Intention via explicit third-party gateway (PayMongo / Xendit)
    const gatewayMethod = body.paymentMethod;
    if (body.stipendCentavos > 0 && gatewayMethod && gatewayMethod !== "MARIBANK_QRPH") {
      const [stipendFund] = await db
        .select()
        .from(funds)
        .where(and(eq(funds.code, "STIPEND"), eq(funds.isActive, true)))
        .limit(1);
      if (!stipendFund) {
        throw new HttpError(409, "Mass stipend fund is currently unavailable");
      }

      const intentionId = uuidv7();
      const trackingCode = generateTrackingCode();
      const donationId = uuidv7();
      const gw = getPaymentGateway();
      const session = await gw.createCheckoutSession({
        donationId,
        trackingCode,
        amountCentavos: body.stipendCentavos,
        description: `Mass Intention Stipend (${trackingCode})`,
        donorName: body.requestedByName,
        donorEmail: body.requestedByEmail ?? null,
        paymentMethod: gatewayMethod,
        successUrl: `${env.APP_BASE_URL}/track?code=${encodeURIComponent(trackingCode)}`,
        cancelUrl: `${env.APP_BASE_URL}/masses`,
      });

      const scopedGatewayIdempotencyKey = body.idempotencyKey
        ? deriveScopedIdempotencyKey("mass:gateway", body.idempotencyKey, [
            body.massScheduleId ?? null,
            body.targetMassDate,
            normalizedTime,
            body.intentionType,
            body.offeredFor,
            body.requestedByName,
            body.requestedByEmail ?? null,
            body.stipendCentavos,
            gatewayMethod,
          ])
        : null;

      await db.transaction(async (tx) => {
        const dRow = {
          id: donationId,
          trackingCode: generateTrackingCode("STIP"),
          fundId: stipendFund.id,
          pledgeId: null,
          parishionerId: null,
          donorName: body.requestedByName,
          donorEmail: body.requestedByEmail ?? null,
          donorPhone: null,
          isAnonymous: false,
          baseAmountCentavos: body.stipendCentavos,
          amountCentavos: body.stipendCentavos,
          channel: session.channel,
          status: "PENDING_PAYMENT",
          idempotencyKey: scopedGatewayIdempotencyKey,
          externalPaymentRef: session.externalPaymentRef,
          proofAttachmentId: null,
          verifiedBy: null,
          verifiedAt: null,
          expiresAt: null,
          paidAt: null,
          notes: `Mass Intention Stipend (${trackingCode})`,
          originNode: env.NODE_ORIGIN,
          updatedAt: now,
          createdAt: now,
        };
        await tx.insert(donations).values(dRow);
        await emitOutboxEvent(tx, {
          entityType: "donations",
          entityId: donationId,
          operation: "APPEND",
          originNode: env.NODE_ORIGIN,
          payload: { ...dRow, updatedAt: now.toISOString(), createdAt: now.toISOString() },
        });

        const mRow = {
          id: intentionId,
          trackingCode,
          massScheduleId: body.massScheduleId ?? null,
          targetMassDate: body.targetMassDate,
          targetMassTime: normalizedTime,
          intentionType: body.intentionType,
          offeredFor: body.offeredFor,
          requestedByName: body.requestedByName,
          requestedByEmail: body.requestedByEmail ?? null,
          stipendCentavos: body.stipendCentavos,
          paymentStatus: "PENDING_PAYMENT",
          donationId,
          status: "AWAITING_PAYMENT",
          approvedBy: null,
          originNode: env.NODE_ORIGIN,
          updatedAt: now,
          createdAt: now,
        };
        await tx.insert(massIntentions).values(mRow);
        await emitOutboxEvent(tx, {
          entityType: "mass_intentions",
          entityId: intentionId,
          operation: "APPEND",
          originNode: env.NODE_ORIGIN,
          payload: { ...mRow, updatedAt: now.toISOString(), createdAt: now.toISOString() },
        });
      });

      return jsonOk(
        {
          intentionId,
          trackingCode,
          status: "AWAITING_PAYMENT",
          paymentStatus: "PENDING_PAYMENT",
          checkoutUrl: session.checkoutUrl,
        },
        201
      );
    }

    // 3. Zero-stipend prayer / free Mass intention
    const intentionId = uuidv7();
    const trackingCode = generateTrackingCode();
    const row = {
      id: intentionId,
      trackingCode,
      massScheduleId: body.massScheduleId ?? null,
      targetMassDate: body.targetMassDate,
      targetMassTime: normalizedTime,
      intentionType: body.intentionType,
      offeredFor: body.offeredFor,
      requestedByName: body.requestedByName,
      requestedByEmail: body.requestedByEmail ?? null,
      stipendCentavos: 0,
      paymentStatus: "NOT_REQUIRED",
      donationId: null,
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
        paymentStatus: "NOT_REQUIRED",
      },
      201
    );
  } catch (err) {
    return jsonError(err);
  }
}
