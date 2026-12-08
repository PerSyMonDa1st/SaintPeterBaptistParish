import { NextRequest } from "next/server";
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { donations, funds, inboundBankCredits } from "@/db/schema/finance";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { formatPhp } from "@/lib/finance/centavos";
import { postLedgerEntry } from "@/lib/finance/ledger";
import { issueOfficialReceipt } from "@/lib/finance/receipts";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { enqueueNotification } from "@/lib/notifications/enqueue";
import { normalizeBankReference } from "@/lib/payments/maribank-email";
import { emitOutboxEvent } from "@/lib/sync/outbox";

const idParamSchema = z.string().uuid("Invalid donation ID");

const verifySchema = z.object({
  decision: z.enum(["CONFIRMED", "REJECTED"]),
  reason: z.string().max(500).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "giving:verify_bank");
    const { id: rawId } = await context.params;
    const parsedId = idParamSchema.safeParse(rawId);
    if (!parsedId.success) {
      throw new HttpError(400, "Invalid donation ID");
    }
    const id = parsedId.data;
    const body = verifySchema.parse(await req.json());
    if (body.decision === "REJECTED" && (!body.reason || body.reason.trim().length < 3)) {
      throw new HttpError(400, "A rejection reason is required when rejecting bank proof");
    }

    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    const result = await getDb().transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(donations)
        .where(eq(donations.id, id))
        .for("update")
        .limit(1);
      const donation = existingRows[0];
      if (!donation) throw new HttpError(404, "Donation not found");
      if (donation.status !== "PENDING_VERIFICATION") {
        throw new HttpError(409, `Donation is already in status ${donation.status}`);
      }

      if (body.decision === "CONFIRMED" && donation.externalPaymentRef?.trim()) {
        const normalizedRef = normalizeBankReference(donation.externalPaymentRef);
        const [duplicateConfirmed] = await tx
          .select({ id: donations.id })
          .from(donations)
          .where(
            and(
              eq(donations.status, "CONFIRMED"),
              ne(donations.id, donation.id),
              sql`upper(regexp_replace(coalesce(${donations.externalPaymentRef}, ''), '[[:space:]]+', '', 'g')) = ${normalizedRef}`
            )
          )
          .limit(1);
        if (duplicateConfirmed) {
          throw new HttpError(409, "That bank transfer reference has already been confirmed on another donation.");
        }

        const [credit] = await tx
          .select()
          .from(inboundBankCredits)
          .where(eq(inboundBankCredits.referenceNo, normalizedRef))
          .for("update")
          .limit(1);
        if (credit && credit.status === "MATCHED" && credit.matchedDonationId !== donation.id) {
          throw new HttpError(409, "That bank transfer reference was already matched to another donation.");
        }
        if (credit && credit.status === "UNMATCHED") {
          await tx
            .update(inboundBankCredits)
            .set({
              status: "MATCHED",
              matchedDonationId: donation.id,
              matchedAt: now,
              matchMethod: "MANUAL",
            })
            .where(eq(inboundBankCredits.id, credit.id));
        }
      }

      const nextNotes = body.reason
        ? `${donation.notes ? `${donation.notes}\n` : ""}Verification note: ${body.reason}`
        : donation.notes;

      const updatedRows = await tx
        .update(donations)
        .set({
          status: body.decision,
          verifiedBy: user.id,
          verifiedAt: now,
          notes: nextNotes,
          updatedAt: now,
        })
        .where(and(eq(donations.id, id), eq(donations.status, "PENDING_VERIFICATION")))
        .returning({ id: donations.id });
      if (!updatedRows[0]) {
        throw new HttpError(409, "Donation verification was already processed concurrently");
      }

      await emitOutboxEvent(tx, {
        entityType: "donations",
        entityId: id,
        operation: "STATE_TRANSITION",
        originNode,
        payload: {
          ...donation,
          status: body.decision,
          verifiedBy: user.id,
          verifiedAt: now.toISOString(),
          notes: nextNotes,
          updatedAt: now.toISOString(),
          createdAt: donation.createdAt.toISOString(),
        },
      });

      if (body.decision === "CONFIRMED") {
        const receipt = await issueOfficialReceipt(tx, {
          sourceType: "DONATION",
          sourceId: donation.id,
          fundId: donation.fundId,
          payerName: donation.donorName,
          amountCentavos: donation.amountCentavos,
          paymentMethod: "BANK_TRANSFER",
          issuedBy: user.id,
          originNode,
        });

        await postLedgerEntry(tx, {
          entryType: "INCOME",
          category: "DONATION",
          fundId: donation.fundId,
          paymentChannel: "MANUAL_BANK_TRANSFER",
          amountCentavos: donation.amountCentavos,
          referenceType: "OFFICIAL_RECEIPT",
          referenceId: receipt.id,
          description: `Verified bank transfer ${receipt.orNumber} (${donation.donorName})`,
          recordedBy: user.id,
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

        await writeAuditLog(tx, {
          actorId: user.id,
          actorRole: user.role,
          action: "BANK_TRANSFER_CONFIRMED",
          entityType: "donations",
          entityId: id,
          afterState: { status: "CONFIRMED", orNumber: receipt.orNumber },
          originNode,
        });

        return { status: "CONFIRMED", officialReceipt: receipt };
      }

      await enqueueNotification(tx, {
        recipient: donation.donorEmail,
        templateName: "BOOKING_STATUS_UPDATED",
        entityId: donation.id,
        eventVersion: "rejected",
        templateVars: {
          title: "GCash / QR Ph / Bank Transfer Donation",
          trackingCode: donation.trackingCode,
          status: "REJECTED",
          note: body.reason ?? "",
        },
        originNode,
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "BANK_TRANSFER_REJECTED",
        entityType: "donations",
        entityId: id,
        afterState: { status: "REJECTED" },
        reason: body.reason,
        originNode,
      });

      return { status: "REJECTED" };
    });

    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
