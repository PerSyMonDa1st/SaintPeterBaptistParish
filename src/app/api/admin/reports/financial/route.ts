import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { financialReportToCsv, generateFinancialReport } from "@/lib/finance/reports";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { generateFinancialReportPdf } from "@/lib/pdf/financial-report";
import { toPhtDateString } from "@/lib/time";
import { isValidCalendarDate, isValidUuid } from "@/lib/time-slots";

export async function GET(req: NextRequest) {
  try {
    await requireStaffCapability(req, "finance:reports");
    const today = toPhtDateString();
    const fromDate = req.nextUrl.searchParams.get("fromDate") || `${today.slice(0, 7)}-01`;
    const toDate = req.nextUrl.searchParams.get("toDate") || today;
    const fundId = req.nextUrl.searchParams.get("fundId");
    const format = req.nextUrl.searchParams.get("format") || "json";

    if (!isValidCalendarDate(fromDate) || !isValidCalendarDate(toDate)) {
      throw new HttpError(400, "Invalid fromDate or toDate calendar date; expected YYYY-MM-DD");
    }
    if (fromDate > toDate) {
      throw new HttpError(400, "fromDate must be on or before toDate");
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
