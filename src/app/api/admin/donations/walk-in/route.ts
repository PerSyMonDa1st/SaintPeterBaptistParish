import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { donations, funds } from "@/db/schema/finance";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { formatPhp, MAX_CENTAVOS } from "@/lib/finance/centavos";
import { listEnrichedDonations } from "@/lib/finance/donations";
import { postLedgerEntry } from "@/lib/finance/ledger";
import { issueOfficialReceipt } from "@/lib/finance/receipts";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import { enqueueNotification } from "@/lib/notifications/enqueue";
import { validateAndStoreAttachment } from "@/lib/storage/attachments";
import { emitOutboxEvent } from "@/lib/sync/outbox";

const walkInSchema = z.object({
  fundId: z.string().uuid(),
  pledgeId: z.string().uuid().nullable().optional(),
  parishionerId: z.string().uuid().nullable().optional(),
  donorName: z.string().trim().min(1).max(160),
  donorEmail: z.string().trim().email().max(255).nullable().optional(),
  donorPhone: z.string().trim().max(40).nullable().optional(),
  isAnonymous: z.boolean().optional().default(false),
  amountCentavos: z.coerce.number().int().positive().max(MAX_CENTAVOS),
  notes: z.string().max(500).nullable().optional(),
});

export async function GET(req: NextRequest) {
  try {
    await requireStaffCapability(req, "giving:read");
    const rows = await listEnrichedDonations(getDb());
    return jsonOk({ donations: rows });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "giving:walkin");
    const contentType = req.headers.get("content-type") ?? "";
    let body: z.infer<typeof walkInSchema>;
    let proofFile: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const maybeFile = formData.get("proof");
      if (maybeFile instanceof File) {
        if (maybeFile.size === 0 && maybeFile.name) {
          throw new HttpError(400, "Uploaded proof file is empty");
        }
        if (maybeFile.size > 0) {
          proofFile = maybeFile;
        }
      }
      body = walkInSchema.parse({
        fundId: formData.get("fundId"),
        pledgeId: formData.get("pledgeId") || null,
        parishionerId: formData.get("parishionerId") || null,
        donorName: formData.get("donorName"),
        donorEmail: formData.get("donorEmail") || null,
        donorPhone: formData.get("donorPhone") || null,
        isAnonymous: formData.get("isAnonymous") === "true",
        amountCentavos: formData.get("amountCentavos"),
        notes: formData.get("notes") || null,
      });
    } else {
      body = walkInSchema.parse(await req.json());
    }

    const db = getDb();
    const originNode = getEnv().NODE_ORIGIN;

    const fundRows = await db
      .select()
      .from(funds)
      .where(and(eq(funds.id, body.fundId), eq(funds.isActive, true)))
      .limit(1);
    const fund = fundRows[0];
    if (!fund) throw new HttpError(404, "Selected fund not found or inactive");

    const donationId = uuidv7();
    const trackingCode = generateTrackingCode();
    const now = new Date();
    const payerName = body.isAnonymous ? "Anonymous" : body.donorName;

    const result = await db.transaction(async (tx) => {
      let proofAttachmentId: string | null = null;
      if (proofFile) {
        const stored = await validateAndStoreAttachment(tx, {
          ownerEntityType: "DONATION_PROOF",
          ownerEntityId: donationId,
          documentLabel: "WALK_IN_SUPPORTING_DOC",
          sensitivity: "STANDARD",
          file: proofFile,
          originNode,
        });
        proofAttachmentId = stored.id;
      }

      const donationRow = {
        id: donationId,
        trackingCode,
        fundId: fund.id,
        pledgeId: body.pledgeId ?? null,
        parishionerId: body.parishionerId ?? null,
        donorName: payerName,
        donorEmail: body.donorEmail ?? null,
        donorPhone: body.donorPhone ?? null,
        isAnonymous: body.isAnonymous,
        amountCentavos: body.amountCentavos,
        channel: "WALK_IN_CASH",
        status: "CONFIRMED",
        externalPaymentRef: null,
        proofAttachmentId,
        verifiedBy: user.id,
        verifiedAt: now,
        notes: body.notes ?? null,
        originNode,
        updatedAt: now,
        createdAt: now,
      };

      await tx.insert(donations).values(donationRow);
      await emitOutboxEvent(tx, {
        entityType: "donations",
        entityId: donationId,
        operation: "APPEND",
        originNode,
        payload: {
          ...donationRow,
          verifiedAt: now.toISOString(),
          updatedAt: now.toISOString(),
          createdAt: now.toISOString(),
        },
      });

      const receipt = await issueOfficialReceipt(tx, {
        sourceType: "DONATION",
        sourceId: donationId,
        fundId: fund.id,
        payerName,
        amountCentavos: body.amountCentavos,
        paymentMethod: "CASH",
        issuedBy: user.id,
        originNode,
      });

      await postLedgerEntry(tx, {
        entryType: "INCOME",
        category: "DONATION",
        fundId: fund.id,
        paymentChannel: "WALK_IN_CASH",
        amountCentavos: body.amountCentavos,
        referenceType: "OFFICIAL_RECEIPT",
        referenceId: receipt.id,
        description: `Walk-in cash donation ${receipt.orNumber} (${payerName})`,
        recordedBy: user.id,
        originNode,
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "WALK_IN_DONATION_RECORDED",
        entityType: "donations",
        entityId: donationId,
        afterState: {
          orNumber: receipt.orNumber,
          amountCentavos: body.amountCentavos,
          fundId: fund.id,
          proofAttachmentId,
        },
        originNode,
      });

      await enqueueNotification(tx, {
        recipient: body.donorEmail,
        templateName: "DONATION_RECEIPT",
        entityId: donationId,
        eventVersion: "confirmed",
        templateVars: {
          orNumber: receipt.orNumber,
          amountFormatted: formatPhp(body.amountCentavos),
          fundName: fund.name,
          trackingCode,
        },
        originNode,
      });

      return {
        donation: donationRow,
        officialReceipt: receipt,
        receiptPdfUrl: `/api/admin/receipts/${receipt.id}/pdf`,
      };
    });

    return jsonOk(result, 201);
  } catch (err) {
    return jsonError(err);
  }
}
