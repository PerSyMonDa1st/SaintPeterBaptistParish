import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getEnv } from "@/lib/env";
import { createPdfCursor, sanitizeWinAnsi } from "./text-layout";

export interface IntentionSheetItem {
  intentionType: string;
  offeredFor: string;
  requestedByName: string;
  targetMassTime: string;
}

export interface MassIntentionSheetOptions {
  scheduleLabel?: string;
}

export async function generateMassIntentionSheetPdf(
  targetDate: string,
  items: IntentionSheetItem[],
  options?: MassIntentionSheetOptions
): Promise<Uint8Array> {
  const env = getEnv();
  const pdfDoc = await PDFDocument.create();
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const parishHeading = sanitizeWinAnsi(`${env.PARISH_NAME} - MASS INTENTIONS`);
  const safeDate = sanitizeWinAnsi(targetDate);
  const safeSchedule = options?.scheduleLabel ? sanitizeWinAnsi(options.scheduleLabel) : null;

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
      newPage.drawText(`Mass Date (PHT): ${safeDate}   |   Page ${pageNumber}`, {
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
  cursor.drawWrapped(`Mass Date (PHT): ${safeDate}   |   Confirmed Intentions: ${items.length}`, {
    x: 48,
    maxWidth: 516,
    font: fontRegular,
    size: 10.5,
    lineHeight: 15,
  });
  if (safeSchedule) {
    cursor.drawWrapped(`Schedule Filter: ${safeSchedule}`, {
      x: 48,
      maxWidth: 516,
      font: fontBold,
      size: 10,
      lineHeight: 14,
      color: rgb(0.25, 0.25, 0.25),
    });
  }
  cursor.y -= 14;

  if (items.length === 0) {
    cursor.drawWrapped("No confirmed or offered Mass intentions scheduled for this date.", {
      x: 48,
      maxWidth: 516,
      font: fontRegular,
      size: 11,
      lineHeight: 16,
      color: rgb(0.35, 0.35, 0.35),
    });
    return pdfDoc.save();
  }

  // Group by Mass time first (chronological string order), then by intention type.
  const byTime = new Map<string, Map<string, IntentionSheetItem[]>>();
  const sortedItems = [...items].sort((a, b) => {
    const timeCmp = a.targetMassTime.localeCompare(b.targetMassTime);
    if (timeCmp !== 0) return timeCmp;
    return a.intentionType.localeCompare(b.intentionType);
  });

  for (const item of sortedItems) {
    const timeKey = item.targetMassTime.slice(0, 5) || item.targetMassTime;
    let byType = byTime.get(timeKey);
    if (!byType) {
      byType = new Map<string, IntentionSheetItem[]>();
      byTime.set(timeKey, byType);
    }
    const list = byType.get(item.intentionType) ?? [];
    list.push(item);
    byType.set(item.intentionType, list);
  }

  for (const [massTime, byType] of byTime.entries()) {
    cursor.ensureSpace(36);
    cursor.drawWrapped(`Mass Time: ${massTime} PHT`, {
      x: 48,
      maxWidth: 516,
      font: fontBold,
      size: 12.5,
      lineHeight: 18,
      color: rgb(0.42, 0.16, 0.06),
    });

    for (const [type, list] of byType.entries()) {
      cursor.ensureSpace(26);
      cursor.drawWrapped(type.replace(/_/g, " "), {
        x: 56,
        maxWidth: 508,
        font: fontBold,
        size: 11,
        lineHeight: 16,
        color: rgb(0.15, 0.15, 0.15),
      });

      for (const row of list) {
        const entry = `- ${row.offeredFor} (Requested by: ${row.requestedByName})`;
        cursor.drawWrapped(entry, {
          x: 68,
          maxWidth: 496,
          font: fontRegular,
          size: 10,
          lineHeight: 14,
        });
      }
      cursor.y -= 6;
    }

    cursor.y -= 8;
  }

  return pdfDoc.save();
}
