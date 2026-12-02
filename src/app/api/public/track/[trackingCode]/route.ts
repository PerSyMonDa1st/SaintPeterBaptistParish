import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { facilities } from "@/db/schema/base-lookup";
import { facilityReservations } from "@/db/schema/facilities-registry";
import { donations, funds, officialReceipts, pledges } from "@/db/schema/finance";
import { massIntentions } from "@/db/schema/masses";
import { sacramentalRequests } from "@/db/schema/sacraments";
import { formatPhp } from "@/lib/finance/centavos";
import { HttpError, jsonError, jsonOk } from "@/lib/http";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ trackingCode: string }> }
) {
  try {
    const { trackingCode } = await context.params;
    const code = trackingCode.trim().toUpperCase();
    const db = getDb();

    const donationRows = await db
      .select({ donation: donations, fundName: funds.name })
      .from(donations)
      .innerJoin(funds, eq(donations.fundId, funds.id))
      .where(eq(donations.trackingCode, code))
      .limit(1);

    if (donationRows[0]) {
      const { donation, fundName } = donationRows[0];
      const receiptRows = await db
        .select()
        .from(officialReceipts)
        .where(and(eq(officialReceipts.sourceType, "DONATION"), eq(officialReceipts.sourceId, donation.id)))
        .limit(1);
      return jsonOk({
        entityType: "DONATION",
        trackingCode: donation.trackingCode,
        title: `${fundName} Donation (${formatPhp(donation.amountCentavos)})`,
        status: donation.status,
        publicStatusNote:
          donation.status === "CONFIRMED"
            ? `Confirmed via ${donation.channel.replace(/_/g, " ")}.`
            : `Current status: ${donation.status}`,
        submittedAt: donation.createdAt.toISOString(),
        updatedAt: donation.updatedAt.toISOString(),
        receiptPdfUrl: receiptRows[0]
          ? `/api/public/track/${encodeURIComponent(donation.trackingCode)}/receipt.pdf`
          : null,
      });
    }

    const pledgeRows = await db
      .select({ pledge: pledges, fundName: funds.name })
      .from(pledges)
      .innerJoin(funds, eq(pledges.fundId, funds.id))
      .where(eq(pledges.trackingCode, code))
      .limit(1);

    if (pledgeRows[0]) {
      const { pledge, fundName } = pledgeRows[0];
      return jsonOk({
        entityType: "PLEDGE",
        trackingCode: pledge.trackingCode,
        title: `${pledge.frequency} Pledge to ${fundName} (${formatPhp(pledge.amountCentavos)})`,
        status: pledge.status,
        publicStatusNote: `Starts ${pledge.startDate}.`,
        submittedAt: pledge.createdAt.toISOString(),
        updatedAt: pledge.updatedAt.toISOString(),
        receiptPdfUrl: null,
      });
    }

    const sacRows = await db
      .select()
      .from(sacramentalRequests)
      .where(eq(sacramentalRequests.trackingCode, code))
      .limit(1);
    if (sacRows[0]) {
      const s = sacRows[0];
      return jsonOk({
        entityType: "SACRAMENTAL_REQUEST",
        trackingCode: s.trackingCode,
        title: `${s.sacramentType} ${s.requestKind === "BOOKING" ? "Booking" : "Certificate Request"}`,
        status: s.status,
        publicStatusNote: s.publicStatusNote ?? `Current status: ${s.status}`,
        submittedAt: s.createdAt.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
        receiptPdfUrl: null,
      });
    }

    const massRows = await db
      .select()
      .from(massIntentions)
      .where(eq(massIntentions.trackingCode, code))
      .limit(1);
    if (massRows[0]) {
      const m = massRows[0];
      let hasReceipt = false;
      if (m.donationId) {
        const receiptRows = await db
          .select({ id: officialReceipts.id })
          .from(officialReceipts)
          .where(
            and(
              eq(officialReceipts.sourceType, "DONATION"),
              eq(officialReceipts.sourceId, m.donationId)
            )
          )
          .limit(1);
        hasReceipt = Boolean(receiptRows[0]);
      }
      if (!hasReceipt) {
        const directReceiptRows = await db
          .select({ id: officialReceipts.id })
          .from(officialReceipts)
          .where(
            and(
              eq(officialReceipts.sourceType, "MASS_INTENTION"),
              eq(officialReceipts.sourceId, m.id)
            )
          )
          .limit(1);
        hasReceipt = Boolean(directReceiptRows[0]);
      }
      return jsonOk({
        entityType: "MASS_INTENTION",
        trackingCode: m.trackingCode,
        title: `${m.intentionType} Mass Intention (${m.targetMassDate})`,
        status: m.status,
        publicStatusNote: `Scheduled for ${m.targetMassDate} ${m.targetMassTime.slice(0, 5)} PHT.`,
        submittedAt: m.createdAt.toISOString(),
        updatedAt: m.updatedAt.toISOString(),
        receiptPdfUrl: hasReceipt
          ? `/api/public/track/${encodeURIComponent(m.trackingCode)}/receipt.pdf`
          : null,
      });
    }

    const facRows = await db
      .select({ res: facilityReservations, facName: facilities.name })
      .from(facilityReservations)
      .innerJoin(facilities, eq(facilityReservations.facilityId, facilities.id))
      .where(eq(facilityReservations.trackingCode, code))
      .limit(1);
    if (facRows[0]) {
      const { res: r, facName } = facRows[0];
      return jsonOk({
        entityType: "FACILITY_RESERVATION",
        trackingCode: r.trackingCode,
        title: `${facName} Reservation`,
        status: r.status,
        publicStatusNote: `Purpose: ${r.purpose}`,
        submittedAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        receiptPdfUrl: null,
      });
    }

    throw new HttpError(404, "No request found for that tracking code");
  } catch (err) {
    return jsonError(err);
  }
}
