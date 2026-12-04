import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import { getEnv } from "@/lib/env";
import { formatPhp } from "@/lib/finance/centavos";
import { formatPhtDateTime } from "@/lib/time";
import { createPdfCursor, sanitizeWinAnsi, wrapTextLines } from "./text-layout";

export interface OfficialReceiptPdfInput {
  orNumber: string;
  issuedAt: Date | string;
  payerName: string;
  fundName: string;
  amountCentavos: number;
  paymentMethod: string;
  sourceType: string;
  status: string;
  verificationToken: string;
}

export async function generateOfficialReceiptPdf(input: OfficialReceiptPdfInput): Promise<Uint8Array> {
  const env = getEnv();
  const pdfDoc = await PDFDocument.create();
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const verifyUrl = `${env.APP_BASE_URL}/verify/${encodeURIComponent(input.verificationToken)}`;
  const qrBuffer = await QRCode.toBuffer(verifyUrl, { width: 120, margin: 1 });
  const qrImage = await pdfDoc.embedPng(qrBuffer);

  const cursor = createPdfCursor(pdfDoc, {
    pageWidth: 420,
    pageHeight: 560,
    topY: 515,
    bottomY: 52,
    onNewPage: (newPage, pageNumber) => {
      newPage.drawText(sanitizeWinAnsi(`${env.PARISH_NAME} - OFFICIAL RECEIPT`), {
        x: 32,
        y: 524,
        size: 10,
        font: fontBold,
        color: rgb(0.42, 0.16, 0.06),
      });
      newPage.drawText(sanitizeWinAnsi(`Receipt No: ${input.orNumber}   |   Page ${pageNumber}`), {
        x: 32,
        y: 508,
        size: 8.5,
        font: fontRegular,
        color: rgb(0.35, 0.35, 0.35),
      });
      return 486;
    },
  });

  cursor.drawWrapped(env.PARISH_NAME, {
    x: 32,
    maxWidth: 356,
    font: fontBold,
    size: 15,
    lineHeight: 19,
    color: rgb(0.42, 0.16, 0.06),
  });
  cursor.drawWrapped("OFFICIAL RECEIPT", {
    x: 32,
    maxWidth: 356,
    font: fontBold,
    size: 12,
    lineHeight: 16,
    color: rgb(0.15, 0.15, 0.15),
  });
  cursor.drawWrapped(`Receipt No: ${input.orNumber}`, {
    x: 32,
    maxWidth: 356,
    font: fontBold,
    size: 11,
    lineHeight: 16,
  });
  cursor.drawWrapped(`Status: ${input.status}`, {
    x: 32,
    maxWidth: 356,
    font: fontBold,
    size: 10,
    lineHeight: 16,
    color: input.status === "VOIDED" ? rgb(0.75, 0.1, 0.1) : rgb(0.05, 0.45, 0.2),
  });

  cursor.y -= 12;
  const rows: Array<[string, string]> = [
    ["Issued (PHT)", formatPhtDateTime(input.issuedAt)],
    ["Received From", input.payerName],
    ["Fund", input.fundName],
    ["Category", input.sourceType.replace(/_/g, " ")],
    ["Payment Method", input.paymentMethod.replace(/_/g, " ")],
    ["Amount", formatPhp(input.amountCentavos)],
  ];

  for (const [label, value] of rows) {
    const valueLines = wrapTextLines(value, fontRegular, 10, 248);
    const needed = Math.max(22, valueLines.length * 14 + 6);
    cursor.ensureSpace(needed);
    cursor.page.drawText(sanitizeWinAnsi(`${label}:`), {
      x: 32,
      y: cursor.y,
      size: 10,
      font: fontBold,
      color: rgb(0.3, 0.3, 0.3),
    });
    for (const line of valueLines) {
      if (line.length > 0) {
        cursor.page.drawText(line, {
          x: 140,
          y: cursor.y,
          size: 10,
          font: fontRegular,
          color: rgb(0.1, 0.1, 0.1),
        });
      }
      cursor.y -= 14;
    }
    cursor.y -= 8;
  }

  // Ensure the QR verification block at y = 72..182 never collides with body text above.
  if (cursor.y < 196) {
    cursor.newPage();
  }

  cursor.page.drawImage(qrImage, { x: 32, y: 72, width: 110, height: 110 });
  cursor.page.drawText("Scan QR code to verify authenticity", {
    x: 155,
    y: 164,
    size: 9,
    font: fontRegular,
    color: rgb(0.35, 0.35, 0.35),
  });
  const urlLines = wrapTextLines(verifyUrl, fontRegular, 7.5, 233);
  let urlY = 148;
  for (const urlLine of urlLines) {
    if (urlY < 48) break;
    cursor.page.drawText(urlLine, {
      x: 155,
      y: urlY,
      size: 7.5,
      font: fontRegular,
      color: rgb(0.45, 0.45, 0.45),
    });
    urlY -= 11;
  }

  return pdfDoc.save();
}
