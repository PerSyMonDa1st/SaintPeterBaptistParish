import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getEnv } from "@/lib/env";

export interface IntentionSheetItem {
  intentionType: string;
  offeredFor: string;
  requestedByName: string;
  targetMassTime: string;
}

export async function generateMassIntentionSheetPdf(
  targetDate: string,
  items: IntentionSheetItem[]
): Promise<Uint8Array> {
  const env = getEnv();
  const pdfDoc = await PDFDocument.create();
  let page = pdfDoc.addPage([612, 792]);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  let y = 740;
  page.drawText(`${env.PARISH_NAME} — MASS INTENTIONS`, {
    x: 48,
    y,
    size: 15,
    font: fontBold,
    color: rgb(0.42, 0.16, 0.06),
  });
  y -= 20;
  page.drawText(`Mass Date (PHT): ${targetDate}   |   Confirmed Intentions: ${items.length}`, {
    x: 48,
    y,
    size: 10.5,
    font: fontRegular,
  });
  y -= 26;

  const grouped = new Map<string, IntentionSheetItem[]>();
  for (const item of items) {
    const list = grouped.get(item.intentionType) ?? [];
    list.push(item);
    grouped.set(item.intentionType, list);
  }

  for (const [type, list] of grouped.entries()) {
    if (y < 90) {
      page = pdfDoc.addPage([612, 792]);
      y = 740;
    }
    page.drawText(type, { x: 48, y, size: 12, font: fontBold });
    y -= 18;
    for (const row of list) {
      if (y < 60) {
        page = pdfDoc.addPage([612, 792]);
        y = 740;
      }
      page.drawText(
        `• [${row.targetMassTime}] ${row.offeredFor} (Requested by: ${row.requestedByName})`.slice(0, 92),
        { x: 60, y, size: 10, font: fontRegular }
      );
      y -= 16;
    }
    y -= 10;
  }

  return pdfDoc.save();
}
