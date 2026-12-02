import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { donations, funds, officialReceipts } from "@/db/schema/finance";
import { massIntentions } from "@/db/schema/masses";
import { HttpError, jsonError } from "@/lib/http";
import { generateOfficialReceiptPdf } from "@/lib/pdf/official-receipt";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ trackingCode: string }> }
) {
  try {
    const { trackingCode } = await context.params;
    const code = trackingCode.trim().toUpperCase();
    const db = getDb();

    const donationRows = await db
      .select()
      .from(donations)
      .where(eq(donations.trackingCode, code))
      .limit(1);
    const donation = donationRows[0];

    let rows: Array<{ receipt: typeof officialReceipts.$inferSelect; fundName: string }> = [];

    if (donation) {
      rows = await db
        .select({ receipt: officialReceipts, fundName: funds.name })
        .from(officialReceipts)
        .innerJoin(funds, eq(officialReceipts.fundId, funds.id))
        .where(
          and(
            eq(officialReceipts.sourceType, "DONATION"),
            eq(officialReceipts.sourceId, donation.id)
          )
        )
        .limit(1);
    } else {
      const massRows = await db
        .select()
        .from(massIntentions)
        .where(eq(massIntentions.trackingCode, code))
        .limit(1);
      const massIntention = massRows[0];
      if (!massIntention) throw new HttpError(404, "Tracking code not found");

      if (massIntention.donationId) {
        rows = await db
          .select({ receipt: officialReceipts, fundName: funds.name })
          .from(officialReceipts)
          .innerJoin(funds, eq(officialReceipts.fundId, funds.id))
          .where(
            and(
              eq(officialReceipts.sourceType, "DONATION"),
              eq(officialReceipts.sourceId, massIntention.donationId)
            )
          )
          .limit(1);
      }
      if (!rows[0]) {
        rows = await db
          .select({ receipt: officialReceipts, fundName: funds.name })
          .from(officialReceipts)
          .innerJoin(funds, eq(officialReceipts.fundId, funds.id))
          .where(
            and(
              eq(officialReceipts.sourceType, "MASS_INTENTION"),
              eq(officialReceipts.sourceId, massIntention.id)
            )
          )
          .limit(1);
      }
    }

    const row = rows[0];
    if (!row) throw new HttpError(404, "No Official Receipt has been issued yet");

    const pdfBytes = await generateOfficialReceiptPdf({
      orNumber: row.receipt.orNumber,
      issuedAt: row.receipt.issuedAt,
      payerName: row.receipt.payerName,
      fundName: row.fundName,
      amountCentavos: row.receipt.amountCentavos,
      paymentMethod: row.receipt.paymentMethod,
      sourceType: row.receipt.sourceType,
      status: row.receipt.status,
      verificationToken: row.receipt.verificationToken,
    });

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${row.receipt.orNumber}.pdf"`,
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
