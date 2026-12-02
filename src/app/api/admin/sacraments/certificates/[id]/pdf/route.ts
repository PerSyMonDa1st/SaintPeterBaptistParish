import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { sacramentalCertificates, sacramentalRegisters } from "@/db/schema/sacraments";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { HttpError, jsonError } from "@/lib/http";
import { generateSacramentalCertificatePdf } from "@/lib/pdf/sacramental-certificate";
import { isValidUuid } from "@/lib/time-slots";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireStaffCapability(req, "sacraments:register_cert");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid certificate ID");
    }
    const rows = await getDb()
      .select({
        cert: sacramentalCertificates,
        reg: sacramentalRegisters,
      })
      .from(sacramentalCertificates)
      .innerJoin(sacramentalRegisters, eq(sacramentalCertificates.registerId, sacramentalRegisters.id))
      .where(eq(sacramentalCertificates.id, id))
      .limit(1);

    const row = rows[0];
    if (!row) throw new HttpError(404, "Certificate not found");

    const pdfBytes = await generateSacramentalCertificatePdf({
      certificateNumber: row.cert.certificateNumber,
      sacramentType: row.reg.sacramentType,
      subjectFullName: row.reg.subjectFullName,
      secondaryFullName: row.reg.secondaryFullName,
      sacramentDate: row.reg.sacramentDate,
      celebrantName: row.reg.celebrantName,
      bookNumber: row.reg.bookNumber,
      pageNumber: row.reg.pageNumber,
      lineNumber: row.reg.lineNumber,
      purpose: row.cert.purpose,
      issuedAt: row.cert.issuedAt,
      status: row.cert.status,
      verificationToken: row.cert.verificationToken,
    });

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${row.cert.certificateNumber}.pdf"`,
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
