import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import { getEnv } from "@/lib/env";
import { formatPhtDateTime } from "@/lib/time";
import { createPdfCursor, sanitizeWinAnsi, wrapTextLines } from "./text-layout";

export interface SacramentalCertificatePdfInput {
  certificateNumber: string;
  sacramentType: string;
  subjectFullName: string;
  secondaryFullName?: string | null;
  sacramentDate: string;
  celebrantName: string;
  bookNumber: string;
  pageNumber: string;
  lineNumber: string;
  purpose: string;
  issuedAt: Date | string;
  status: string;
  verificationToken: string;
}

export async function generateSacramentalCertificatePdf(
  input: SacramentalCertificatePdfInput
): Promise<Uint8Array> {
  const env = getEnv();
  const pdfDoc = await PDFDocument.create();
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const verifyUrl = `${env.APP_BASE_URL}/verify/${encodeURIComponent(input.verificationToken)}`;
  const qrBuffer = await QRCode.toBuffer(verifyUrl, { width: 120, margin: 1 });
  const qrImage = await pdfDoc.embedPng(qrBuffer);

  const cursor = createPdfCursor(pdfDoc, {
    pageWidth: 612,
    pageHeight: 792,
    topY: 724,
    bottomY: 56,
    onNewPage: (newPage, pageNumber) => {
      newPage.drawText(sanitizeWinAnsi(env.PARISH_NAME.toUpperCase()), {
        x: 64,
        y: 744,
        size: 11,
        font: fontBold,
        color: rgb(0.42, 0.16, 0.06),
      });
      newPage.drawText(
        sanitizeWinAnsi(`Certificate No: ${input.certificateNumber}   |   Page ${pageNumber}`),
        {
          x: 64,
          y: 728,
          size: 9,
          font: fontRegular,
          color: rgb(0.35, 0.35, 0.35),
        }
      );
      return 700;
    },
  });

  cursor.drawWrapped(env.PARISH_NAME.toUpperCase(), {
    x: 64,
    maxWidth: 484,
    font: fontBold,
    size: 16,
    lineHeight: 22,
    color: rgb(0.42, 0.16, 0.06),
  });
  cursor.drawWrapped(`CERTIFICATE OF ${input.sacramentType.replace(/_/g, " ")}`, {
    x: 64,
    maxWidth: 484,
    font: fontBold,
    size: 18,
    lineHeight: 24,
    color: rgb(0.1, 0.1, 0.1),
  });
  cursor.drawWrapped(`Certificate No: ${input.certificateNumber}   |   Status: ${input.status}`, {
    x: 64,
    maxWidth: 484,
    font: fontBold,
    size: 10,
    lineHeight: 16,
    color: input.status === "REVOKED" ? rgb(0.75, 0.1, 0.1) : rgb(0.15, 0.4, 0.2),
  });

  cursor.y -= 20;
  const rows: Array<[string, string]> = [
    ["Recipient Name", input.subjectFullName],
    ...(input.secondaryFullName
      ? ([["Spouse / Co-Recipient", input.secondaryFullName]] as Array<[string, string]>)
      : []),
    ["Date Administered", input.sacramentDate],
    ["Officiating Minister", input.celebrantName],
    [
      "Parish Register Ref",
      `Book ${input.bookNumber}, Page ${input.pageNumber}, Line ${input.lineNumber}`,
    ],
    ["Purpose", input.purpose],
    ["Date Issued (PHT)", formatPhtDateTime(input.issuedAt)],
  ];

  for (const [label, value] of rows) {
    const valueLines = wrapTextLines(value, fontRegular, 11, 328);
    const needed = Math.max(26, valueLines.length * 16 + 10);
    cursor.ensureSpace(needed);
    cursor.page.drawText(sanitizeWinAnsi(`${label}:`), {
      x: 64,
      y: cursor.y,
      size: 11,
      font: fontBold,
      color: rgb(0.3, 0.3, 0.3),
    });
    for (const line of valueLines) {
      if (line.length > 0) {
        cursor.page.drawText(line, {
          x: 220,
          y: cursor.y,
          size: 11,
          font: fontRegular,
          color: rgb(0.1, 0.1, 0.1),
        });
      }
      cursor.y -= 16;
    }
    cursor.y -= 10;
  }

  // Ensure the QR block at y = 80..190 never overlaps long multi-line fields above.
  if (cursor.y < 204) {
    cursor.newPage();
  }

  cursor.page.drawImage(qrImage, { x: 64, y: 80, width: 110, height: 110 });
  cursor.page.drawText("Scan QR code to verify certificate authenticity online", {
    x: 190,
    y: 170,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.35, 0.35, 0.35),
  });
  const urlLines = wrapTextLines(verifyUrl, fontRegular, 8, 358);
  let urlY = 152;
  for (const urlLine of urlLines) {
    if (urlY < 56) break;
    cursor.page.drawText(urlLine, {
      x: 190,
      y: urlY,
      size: 8,
      font: fontRegular,
      color: rgb(0.5, 0.5, 0.5),
    });
    urlY -= 12;
  }

  return pdfDoc.save();
}
