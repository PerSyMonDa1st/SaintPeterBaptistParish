import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { donations, funds } from "@/db/schema/finance";
import { getEnv } from "@/lib/env";
import { MAX_CENTAVOS } from "@/lib/finance/centavos";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import { generateMariBankQrPresentation } from "@/lib/payments/maribank-email";
import { insertUniqueMariBankDonation } from "@/lib/payments/settlement";

const sessionSchema = z.object({
  fundId: z.string().uuid(),
  donorName: z.string().trim().min(1).max(160),
  donorEmail: z.string().trim().email().max(255).nullable().optional(),
  donorPhone: z
    .string()
    .trim()
    .regex(/^09\d{9}$/, "Mobile number must start with 09 and have 11 digits")
    .nullable()
    .optional(),
  isAnonymous: z.boolean().optional().default(false),
  baseAmountCentavos: z
    .number()
    .int()
    .min(100)
    .max(MAX_CENTAVOS - 200),
  notes: z.string().trim().max(500).nullable().optional(),
  idempotencyKey: z.string().trim().min(8).max(64).nullable().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = sessionSchema.parse(await req.json());
    const db = getDb();
    const env = getEnv();

    const fundRows = await db
      .select()
      .from(funds)
      .where(and(eq(funds.id, body.fundId), eq(funds.isActive, true)))
      .limit(1);
    if (!fundRows[0]) {
      throw new HttpError(404, "Selected parish fund was not found or is inactive");
    }

    if (body.idempotencyKey) {
      const existingRows = await db
        .select()
        .from(donations)
        .where(eq(donations.idempotencyKey, body.idempotencyKey))
        .limit(1);
      const existing = existingRows[0];
      if (existing) {
        const qr =
          existing.status === "PENDING_PAYMENT"
            ? await generateMariBankQrPresentation(
                existing.amountCentavos,
                env.MARIBANK_QRPH_BASE_PAYLOAD
              )
            : { qrDataUrl: null, qrImageUrl: "/images/maribank-qr.png", isDynamicQr: false };

        return jsonOk(
          {
            donationId: existing.id,
            trackingCode: existing.trackingCode,
            status: existing.status,
            baseAmountCentavos: existing.baseAmountCentavos ?? existing.amountCentavos,
            amountCentavos: existing.amountCentavos,
            expiresAt: existing.expiresAt ? existing.expiresAt.toISOString() : null,
            ...qr,
            accountLast4: env.MARIBANK_ACCOUNT_LAST4,
          },
          200
        );
      }
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + env.PAYMENT_SESSION_TTL_MINUTES * 60_000);
    const donationId = uuidv7();
    const trackingCode = generateTrackingCode();

    const record = await db.transaction(async (tx) => {
      return insertUniqueMariBankDonation(tx, {
        id: donationId,
        trackingCode,
        fundId: body.fundId,
        donorName: body.isAnonymous ? "Anonymous" : body.donorName,
        donorEmail: body.donorEmail ?? null,
        donorPhone: body.donorPhone ?? null,
        isAnonymous: body.isAnonymous,
        baseAmountCentavos: body.baseAmountCentavos,
        idempotencyKey: body.idempotencyKey ?? null,
        notes: body.notes ?? null,
        originNode: env.NODE_ORIGIN,
        expiresAt,
        now,
      });
    });

    const qr = await generateMariBankQrPresentation(
      record.amountCentavos,
      env.MARIBANK_QRPH_BASE_PAYLOAD
    );

    return jsonOk(
      {
        donationId: record.id,
        trackingCode: record.trackingCode,
        status: record.status,
        baseAmountCentavos: record.baseAmountCentavos ?? record.amountCentavos,
        amountCentavos: record.amountCentavos,
        expiresAt: expiresAt.toISOString(),
        ...qr,
        accountLast4: env.MARIBANK_ACCOUNT_LAST4,
      },
      201
    );
  } catch (err) {
    return jsonError(err);
  }
}
