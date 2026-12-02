import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getEnv } from "@/lib/env";
import type { FinancialReportSummary } from "@/lib/finance/reports";

export async function generateFinancialReportPdf(report: FinancialReportSummary): Promise<Uint8Array> {
  const env = getEnv();
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([612, 792]);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  let y = 740;
  page.drawText(`${env.PARISH_NAME} — FINANCIAL SUMMARY`, {
    x: 48,
    y,
    size: 15,
    font: fontBold,
    color: rgb(0.42, 0.16, 0.06),
  });
  y -= 18;
  page.drawText(`Period (Asia/Manila PHT): ${report.fromDate} to ${report.toDate}`, {
    x: 48,
    y,
    size: 10.5,
    font: fontRegular,
  });

  y -= 28;
  const summaryLines: Array<[string, string]> = [
    ["Total Income", report.totals.incomeFormatted],
    ["Void Reversals", report.totals.voidReversalFormatted],
    ["Total Expenses", report.totals.expenseFormatted],
    ["Net Parish Balance", report.totals.netFormatted],
  ];
  for (const [k, v] of summaryLines) {
    page.drawText(`${k}:`, { x: 48, y, size: 11, font: fontBold });
    page.drawText(v, { x: 240, y, size: 11, font: fontRegular });
    y -= 20;
  }

  y -= 16;
  page.drawText("Breakdown by Fund", { x: 48, y, size: 12, font: fontBold });
  y -= 18;
  for (const f of report.byFund) {
    page.drawText(`${f.fundName} (${f.fundCode})`, { x: 56, y, size: 10, font: fontRegular });
    page.drawText(f.netFormatted, { x: 340, y, size: 10, font: fontRegular });
    y -= 16;
  }

  y -= 16;
  page.drawText("Breakdown by Payment Channel", { x: 48, y, size: 12, font: fontBold });
  y -= 18;
  for (const c of report.byChannel) {
    page.drawText(`${c.paymentChannel} [${c.entryType}]`, { x: 56, y, size: 10, font: fontRegular });
    page.drawText(c.totalFormatted, { x: 340, y, size: 10, font: fontRegular });
    y -= 16;
  }

  return pdfDoc.save();
}
