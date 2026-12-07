import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { donations, funds } from "@/db/schema/finance";
import { getEnv } from "@/lib/env";
import { MAX_CENTAVOS } from "@/lib/finance/centavos";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import { enqueueNotification } from "@/lib/notifications/enqueue";
import { validateAndStoreAttachment } from "@/lib/storage/attachments";
import { emitOutboxEvent } from "@/lib/sync/outbox";

const manualBankSchema = z.object({
  fundId: z.string().uuid(),
  donorName: z.string().trim().min(1).max(160),
  donorEmail: z.string().email().nullable().optional(),
  donorPhone: z
    .string()
    .trim()
    .regex(/^09\d{9}$/, "Mobile number must start with 09 and have 11 digits")
    .nullable()
    .optional(),
  isAnonymous: z.coerce.boolean().optional().default(false),
  amountCentavos: z.coerce.number().int().min(100).max(MAX_CENTAVOS),
  externalPaymentRef: z.string().trim().max(128).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const proof = formData.get("proof");
    if (!(proof instanceof File)) {
      throw new HttpError(400, "Proof of bank transfer file is required.");
    }

    const body = manualBankSchema.parse({
      fundId: formData.get("fundId"),
      donorName: formData.get("donorName"),
      donorEmail: formData.get("donorEmail") || null,
      donorPhone: formData.get("donorPhone") || null,
      isAnonymous: formData.get("isAnonymous") === "true",
      amountCentavos: formData.get("amountCentavos"),
      externalPaymentRef: formData.get("externalPaymentRef") || null,
      notes: formData.get("notes") || null,
    });

    const db = getDb();
    const env = getEnv();
    const fundRows = await db
      .select()
      .from(funds)
      .where(and(eq(funds.id, body.fundId), eq(funds.isActive, true)))
      .limit(1);
    if (!fundRows[0]) {
      throw new HttpError(404, "Selected fund not found or inactive");
    }

    const donationId = uuidv7();
    const trackingCode = generateTrackingCode();
    const now = new Date();

    await db.transaction(async (tx) => {
      const attachment = await validateAndStoreAttachment(tx, {
        ownerEntityType: "DONATION_PROOF",
        ownerEntityId: donationId,
        documentLabel: "BANK_TRANSFER_SLIP",
        sensitivity: "STANDARD",
        file: proof,
        originNode: env.NODE_ORIGIN,
      });

      const record = {
        id: donationId,
        trackingCode,
        fundId: body.fundId,
        pledgeId: null,
        parishionerId: null,
        donorName: body.isAnonymous ? "Anonymous" : body.donorName,
        donorEmail: body.donorEmail ?? null,
        donorPhone: body.donorPhone ?? null,
        isAnonymous: body.isAnonymous,
        amountCentavos: body.amountCentavos,
        channel: "MANUAL_BANK_TRANSFER",
        status: "PENDING_VERIFICATION",
        externalPaymentRef: body.externalPaymentRef ?? null,
        proofAttachmentId: attachment.id,
        verifiedBy: null,
        verifiedAt: null,
        notes: body.notes ?? null,
        originNode: env.NODE_ORIGIN,
        updatedAt: now,
        createdAt: now,
      };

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

      await enqueueNotification(tx, {
        recipient: body.donorEmail,
        templateName: "BOOKING_SUBMITTED",
        entityId: donationId,
        eventVersion: "v1",
        templateVars: {
          title: "GCash / QR Ph / Bank Transfer Donation (Pending Verification)",
          trackingCode,
        },
        originNode: env.NODE_ORIGIN,
      });
    });

    return jsonOk(
      {
        donationId,
        trackingCode,
        status: "PENDING_VERIFICATION",
      },
      201
    );
  } catch (err) {
    return jsonError(err);
  }
}
