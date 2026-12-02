import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import { getEnv } from "@/lib/env";
import { formatPhp } from "@/lib/finance/centavos";
import { formatPhtDateTime } from "@/lib/time";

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
  const page = pdfDoc.addPage([420, 560]);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const verifyUrl = `${env.APP_BASE_URL}/verify/${encodeURIComponent(input.verificationToken)}`;
  const qrBuffer = await QRCode.toBuffer(verifyUrl, { width: 120, margin: 1 });
  const qrImage = await pdfDoc.embedPng(qrBuffer);

  let y = 515;
  page.drawText(env.PARISH_NAME, { x: 32, y, size: 15, font: fontBold, color: rgb(0.42, 0.16, 0.06) });
  y -= 18;
  page.drawText("OFFICIAL RECEIPT", { x: 32, y, size: 12, font: fontBold, color: rgb(0.15, 0.15, 0.15) });
  y -= 16;
  page.drawText(`Receipt No: ${input.orNumber}`, { x: 32, y, size: 11, font: fontBold });
  y -= 16;
  page.drawText(`Status: ${input.status}`, {
    x: 32,
    y,
    size: 10,
    font: fontBold,
    color: input.status === "VOIDED" ? rgb(0.75, 0.1, 0.1) : rgb(0.05, 0.45, 0.2),
  });

  y -= 28;
  const rows: Array<[string, string]> = [
    ["Issued (PHT)", formatPhtDateTime(input.issuedAt)],
    ["Received From", input.payerName],
    ["Fund", input.fundName],
    ["Category", input.sourceType.replace(/_/g, " ")],
    ["Payment Method", input.paymentMethod.replace(/_/g, " ")],
    ["Amount", formatPhp(input.amountCentavos)],
  ];

  for (const [label, value] of rows) {
    page.drawText(`${label}:`, { x: 32, y, size: 10, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    page.drawText(value, { x: 140, y, size: 10, font: fontRegular, color: rgb(0.1, 0.1, 0.1) });
    y -= 22;
  }

  page.drawImage(qrImage, { x: 32, y: 72, width: 110, height: 110 });
  page.drawText("Scan QR code to verify authenticity", {
    x: 155,
    y: 130,
    size: 9,
    font: fontRegular,
    color: rgb(0.35, 0.35, 0.35),
  });
  page.drawText(verifyUrl.slice(0, 58), {
    x: 155,
    y: 114,
    size: 7.5,
    font: fontRegular,
    color: rgb(0.45, 0.45, 0.45),
  });

  return pdfDoc.save();
}
