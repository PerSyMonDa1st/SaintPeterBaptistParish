import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { funds, officialReceipts } from "@/db/schema/finance";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { HttpError, jsonError } from "@/lib/http";
import { generateOfficialReceiptPdf } from "@/lib/pdf/official-receipt";
import { isValidUuid } from "@/lib/time-slots";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireStaffCapability(req, "receipts:read");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid receipt ID");
    }
    const rows = await getDb()
      .select({
        receipt: officialReceipts,
        fundName: funds.name,
      })
      .from(officialReceipts)
      .innerJoin(funds, eq(officialReceipts.fundId, funds.id))
      .where(eq(officialReceipts.id, id))
      .limit(1);

    const row = rows[0];
    if (!row) throw new HttpError(404, "Official Receipt not found");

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
