import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { funds, officialReceipts, receiptVoids } from "@/db/schema/finance";
import { sacramentalCertificates, sacramentalRegisters } from "@/db/schema/sacraments";
import { HttpError } from "@/lib/http";
import { isValidVerificationTokenSignature } from "@/lib/verify-token";
import { formatPhp } from "@/lib/finance/centavos";
import { formatPhtDateTime } from "@/lib/time";

export function maskName(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => (part.length <= 1 ? "*" : `${part[0]}${"*".repeat(Math.min(3, part.length - 1))}`))
    .join(" ");
}

export async function lookupVerificationToken(token: string) {
  if (!isValidVerificationTokenSignature(token)) {
    throw new HttpError(404, "Verification token is invalid or unrecognized");
  }
  const db = getDb();

  const receiptRows = await db
    .select({
      receipt: officialReceipts,
      fundName: funds.name,
    })
    .from(officialReceipts)
    .innerJoin(funds, eq(officialReceipts.fundId, funds.id))
    .where(eq(officialReceipts.verificationToken, token))
    .limit(1);

  if (receiptRows[0]) {
    const { receipt, fundName } = receiptRows[0];
    let statusChangedAtPht: string | null = null;
    if (receipt.status === "VOIDED") {
      const voidRows = await db
        .select()
        .from(receiptVoids)
        .where(eq(receiptVoids.officialReceiptId, receipt.id))
        .limit(1);
      if (voidRows[0]) statusChangedAtPht = formatPhtDateTime(voidRows[0].voidedAt);
    }
    return {
      documentType: "OFFICIAL_RECEIPT" as const,
      documentNumber: receipt.orNumber,
      status: receipt.status === "ISSUED" ? ("VALID" as const) : ("VOIDED" as const),
      issuedAtPht: formatPhtDateTime(receipt.issuedAt),
      statusChangedAtPht,
      summary: {
        fundName,
        amountFormatted: formatPhp(receipt.amountCentavos),
        payerDisplay: maskName(receipt.payerName),
      },
    };
  }

  const certRows = await db
    .select({
      cert: sacramentalCertificates,
      reg: sacramentalRegisters,
    })
    .from(sacramentalCertificates)
    .innerJoin(sacramentalRegisters, eq(sacramentalCertificates.registerId, sacramentalRegisters.id))
    .where(eq(sacramentalCertificates.verificationToken, token))
    .limit(1);

  if (certRows[0]) {
    const { cert, reg } = certRows[0];
    return {
      documentType: "SACRAMENTAL_CERTIFICATE" as const,
      documentNumber: cert.certificateNumber,
      status: cert.status === "VALID" ? ("VALID" as const) : ("REVOKED" as const),
      issuedAtPht: formatPhtDateTime(cert.issuedAt),
      statusChangedAtPht: cert.revokedAt ? formatPhtDateTime(cert.revokedAt) : null,
      summary: {
        sacramentType: reg.sacramentType,
        recipientDisplay: maskName(reg.subjectFullName),
        sacramentDate: reg.sacramentDate,
      },
    };
  }

  return null;
}
