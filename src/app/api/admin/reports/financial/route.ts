import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { financialReportToCsv, generateFinancialReport } from "@/lib/finance/reports";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { generateFinancialReportPdf } from "@/lib/pdf/financial-report";
import { toPhtDateString } from "@/lib/time";
import { isValidUuid } from "@/lib/time-slots";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: NextRequest) {
  try {
    await requireStaffCapability(req, "finance:reports");
    const today = toPhtDateString();
    const fromDate = req.nextUrl.searchParams.get("fromDate") || `${today.slice(0, 7)}-01`;
    const toDate = req.nextUrl.searchParams.get("toDate") || today;
    const fundId = req.nextUrl.searchParams.get("fundId");
    const format = req.nextUrl.searchParams.get("format") || "json";

    if (!DATE_RE.test(fromDate) || !DATE_RE.test(toDate)) {
      throw new HttpError(400, "Invalid fromDate or toDate format; expected YYYY-MM-DD");
    }
    if (fundId && !isValidUuid(fundId)) {
      throw new HttpError(400, "Invalid fundId format");
    }

    const report = await generateFinancialReport(getDb(), { fromDate, toDate, fundId });

    if (format === "csv") {
      return new NextResponse(financialReportToCsv(report), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="spbp-finance-${fromDate}-to-${toDate}.csv"`,
        },
      });
    }

    if (format === "pdf") {
      const pdfBytes = await generateFinancialReportPdf(report);
      return new NextResponse(Buffer.from(pdfBytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="spbp-finance-${fromDate}-to-${toDate}.pdf"`,
        },
      });
    }

    return jsonOk(report);
  } catch (err) {
    return jsonError(err);
  }
}
