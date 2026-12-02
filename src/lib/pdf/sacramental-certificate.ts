import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import { getEnv } from "@/lib/env";
import { formatPhtDateTime } from "@/lib/time";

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
  const page = pdfDoc.addPage([612, 792]);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const verifyUrl = `${env.APP_BASE_URL}/verify/${encodeURIComponent(input.verificationToken)}`;
  const qrBuffer = await QRCode.toBuffer(verifyUrl, { width: 120, margin: 1 });
  const qrImage = await pdfDoc.embedPng(qrBuffer);

  let y = 720;
  page.drawText(env.PARISH_NAME.toUpperCase(), {
    x: 64,
    y,
    size: 16,
    font: fontBold,
    color: rgb(0.42, 0.16, 0.06),
  });
  y -= 26;
  page.drawText(`CERTIFICATE OF ${input.sacramentType}`, {
    x: 64,
    y,
    size: 18,
    font: fontBold,
    color: rgb(0.1, 0.1, 0.1),
  });
  y -= 20;
  page.drawText(`Certificate No: ${input.certificateNumber}   |   Status: ${input.status}`, {
    x: 64,
    y,
    size: 10,
    font: fontBold,
    color: input.status === "REVOKED" ? rgb(0.75, 0.1, 0.1) : rgb(0.15, 0.4, 0.2),
  });

  y -= 40;
  const rows: Array<[string, string]> = [
    ["Recipient Name", input.subjectFullName],
    ...(input.secondaryFullName ? ([["Spouse / Co-Recipient", input.secondaryFullName]] as Array<[string, string]>) : []),
    ["Date Administered", input.sacramentDate],
    ["Officiating Minister", input.celebrantName],
    ["Parish Register Ref", `Book ${input.bookNumber}, Page ${input.pageNumber}, Line ${input.lineNumber}`],
    ["Purpose", input.purpose],
    ["Date Issued (PHT)", formatPhtDateTime(input.issuedAt)],
  ];

  for (const [label, value] of rows) {
    page.drawText(`${label}:`, { x: 64, y, size: 11, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    page.drawText(value, { x: 220, y, size: 11, font: fontRegular, color: rgb(0.1, 0.1, 0.1) });
    y -= 28;
  }

  page.drawImage(qrImage, { x: 64, y: 80, width: 110, height: 110 });
  page.drawText("Scan QR code to verify certificate authenticity online", {
    x: 190,
    y: 138,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.35, 0.35, 0.35),
  });
  page.drawText(verifyUrl.slice(0, 70), {
    x: 190,
    y: 120,
    size: 8,
    font: fontRegular,
    color: rgb(0.5, 0.5, 0.5),
  });

  return pdfDoc.save();
}
