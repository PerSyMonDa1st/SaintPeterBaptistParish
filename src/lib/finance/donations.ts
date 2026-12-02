import { and, desc, eq } from "drizzle-orm";
import type { AppDb } from "@/db";
import { documentAttachments } from "@/db/schema/documents-notifications";
import { donations, funds, officialReceipts } from "@/db/schema/finance";

export async function listEnrichedDonations(db: AppDb) {
  return db
    .select({
      id: donations.id,
      trackingCode: donations.trackingCode,
      fundId: donations.fundId,
      fundCode: funds.code,
      fundName: funds.name,
      pledgeId: donations.pledgeId,
      parishionerId: donations.parishionerId,
      donorName: donations.donorName,
      donorEmail: donations.donorEmail,
      donorPhone: donations.donorPhone,
      isAnonymous: donations.isAnonymous,
      amountCentavos: donations.amountCentavos,
      channel: donations.channel,
      status: donations.status,
      externalPaymentRef: donations.externalPaymentRef,
      proofAttachmentId: donations.proofAttachmentId,
      proofFilename: documentAttachments.originalFilename,
      receiptId: officialReceipts.id,
      orNumber: officialReceipts.orNumber,
      receiptStatus: officialReceipts.status,
      verifiedBy: donations.verifiedBy,
      verifiedAt: donations.verifiedAt,
      notes: donations.notes,
      originNode: donations.originNode,
      updatedAt: donations.updatedAt,
      createdAt: donations.createdAt,
    })
    .from(donations)
    .leftJoin(funds, eq(donations.fundId, funds.id))
    .leftJoin(
      officialReceipts,
      and(eq(officialReceipts.sourceType, "DONATION"), eq(officialReceipts.sourceId, donations.id))
    )
    .leftJoin(documentAttachments, eq(donations.proofAttachmentId, documentAttachments.id))
    .orderBy(desc(donations.createdAt))
    .limit(100);
}
