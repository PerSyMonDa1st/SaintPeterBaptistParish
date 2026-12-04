import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getEnv } from "@/lib/env";
import type { FinancialReportSummary } from "@/lib/finance/reports";
import { createPdfCursor, sanitizeWinAnsi, wrapTextLines } from "./text-layout";

export async function generateFinancialReportPdf(report: FinancialReportSummary): Promise<Uint8Array> {
  const env = getEnv();
  const pdfDoc = await PDFDocument.create();
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const parishHeading = sanitizeWinAnsi(`${env.PARISH_NAME} - FINANCIAL SUMMARY`);
  const periodLabel = sanitizeWinAnsi(
    `Period (Asia/Manila PHT): ${report.fromDate} to ${report.toDate}`
  );

  const cursor = createPdfCursor(pdfDoc, {
    pageWidth: 612,
    pageHeight: 792,
    topY: 744,
    bottomY: 56,
    onNewPage: (newPage, pageNumber) => {
      newPage.drawText(parishHeading, {
        x: 48,
        y: 752,
        size: 11,
        font: fontBold,
        color: rgb(0.42, 0.16, 0.06),
      });
      newPage.drawText(`${periodLabel}   |   Page ${pageNumber}`, {
        x: 48,
        y: 736,
        size: 9,
        font: fontRegular,
        color: rgb(0.35, 0.35, 0.35),
      });
      return 710;
    },
  });

  cursor.drawWrapped(parishHeading, {
    x: 48,
    maxWidth: 516,
    font: fontBold,
    size: 15,
    lineHeight: 20,
    color: rgb(0.42, 0.16, 0.06),
  });
  cursor.drawWrapped(periodLabel, {
    x: 48,
    maxWidth: 516,
    font: fontRegular,
    size: 10.5,
    lineHeight: 16,
  });

  cursor.y -= 14;
  const summaryLines: Array<[string, string]> = [
    ["Total Income", report.totals.incomeFormatted],
    ["Void Reversals", report.totals.voidReversalFormatted],
    ["Total Expenses", report.totals.expenseFormatted],
    ["Ledger Adjustments", report.totals.adjustmentFormatted],
    ["Net Parish Balance", report.totals.netFormatted],
  ];
  for (const [k, v] of summaryLines) {
    cursor.ensureSpace(20);
    cursor.page.drawText(sanitizeWinAnsi(`${k}:`), { x: 48, y: cursor.y, size: 11, font: fontBold });
    cursor.page.drawText(sanitizeWinAnsi(v), { x: 240, y: cursor.y, size: 11, font: fontRegular });
    cursor.y -= 20;
  }

  cursor.y -= 12;
  cursor.ensureSpace(28);
  cursor.page.drawText("Breakdown by Fund", { x: 48, y: cursor.y, size: 12, font: fontBold });
  cursor.y -= 18;

  if (report.byFund.length === 0) {
    cursor.drawWrapped("No fund entries recorded for this period.", {
      x: 56,
      maxWidth: 500,
      font: fontRegular,
      size: 10,
      lineHeight: 15,
      color: rgb(0.35, 0.35, 0.35),
    });
  } else {
    for (const f of report.byFund) {
      const labelLines = wrapTextLines(`${f.fundName} (${f.fundCode})`, fontRegular, 10, 290);
      const rowHeight = Math.max(16, labelLines.length * 14 + 2);
      cursor.ensureSpace(rowHeight);
      const rowStartY = cursor.y;
      cursor.page.drawText(sanitizeWinAnsi(f.netFormatted), {
        x: 360,
        y: rowStartY,
        size: 10,
        font: fontRegular,
      });
      for (const line of labelLines) {
        if (line.length > 0) {
          cursor.page.drawText(line, { x: 56, y: cursor.y, size: 10, font: fontRegular });
        }
        cursor.y -= 14;
      }
      cursor.y -= 2;
    }
  }

  cursor.y -= 12;
  cursor.ensureSpace(28);
  cursor.page.drawText("Breakdown by Payment Channel", { x: 48, y: cursor.y, size: 12, font: fontBold });
  cursor.y -= 18;

  if (report.byChannel.length === 0) {
    cursor.drawWrapped("No payment channel entries recorded for this period.", {
      x: 56,
      maxWidth: 500,
      font: fontRegular,
      size: 10,
      lineHeight: 15,
      color: rgb(0.35, 0.35, 0.35),
    });
  } else {
    for (const c of report.byChannel) {
      const channelLines = wrapTextLines(
        `${c.paymentChannel} [${c.entryType}]`,
        fontRegular,
        10,
        290
      );
      const rowHeight = Math.max(16, channelLines.length * 14 + 2);
      cursor.ensureSpace(rowHeight);
      const rowStartY = cursor.y;
      cursor.page.drawText(sanitizeWinAnsi(c.totalFormatted), {
        x: 360,
        y: rowStartY,
        size: 10,
        font: fontRegular,
      });
      for (const line of channelLines) {
        if (line.length > 0) {
          cursor.page.drawText(line, { x: 56, y: cursor.y, size: 10, font: fontRegular });
        }
        cursor.y -= 14;
      }
      cursor.y -= 2;
    }
  }

  return pdfDoc.save();
}
