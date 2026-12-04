import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { generateFinancialReportPdf } from "@/lib/pdf/financial-report";
import { generateMassIntentionSheetPdf } from "@/lib/pdf/mass-intention-sheet";
import { generateOfficialReceiptPdf } from "@/lib/pdf/official-receipt";
import { generateSacramentalCertificatePdf } from "@/lib/pdf/sacramental-certificate";
import { sanitizeWinAnsi, wrapTextLines } from "@/lib/pdf/text-layout";

describe("PDF WinAnsi Sanitization, Wrapping & Pagination", () => {
  it("sanitizes Filipino diacritics, currency signs, zero-width chars, and unsupported glyphs", async () => {
    const sample = "Niño Señor Peña — \u20B11,500.00\u200B → Test 😊 漢字";
    const sanitized = sanitizeWinAnsi(sample);

    expect(sanitized).toContain("Niño Señor Peña");
    expect(sanitized).toContain("PHP 1,500.00");
    expect(sanitized).not.toContain("\u200B");
    expect(sanitized).toContain("->");
    expect(sanitized).not.toContain("😊");
    expect(sanitized).not.toContain("漢字");

    // Decomposed Latin-1 n + combining tilde normalizes cleanly to WinAnsi ñ
    expect(sanitizeWinAnsi("Nin\u0303o")).toBe("Niño");

    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    expect(() => font.encodeText(sanitized)).not.toThrow();
  });

  it("wraps paragraphs and breaks overlong unbroken tokens strictly within maxWidth", async () => {
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const maxWidth = 180;
    const text =
      "Please verify using https://parish.example.org/verify/super-long-token-without-any-spaces-or-hyphens-0123456789abcdefghijklmnopqrstuvwxyz for records.";

    const lines = wrapTextLines(text, font, 10, maxWidth);
    expect(lines.length).toBeGreaterThan(2);
    for (const line of lines) {
      expect(font.widthOfTextAtSize(line, 10)).toBeLessThanOrEqual(maxWidth + 0.01);
    }
  });

  it("renders multi-page and empty Mass intention sheet PDFs safely", async () => {
    const emptyBytes = await generateMassIntentionSheetPdf("2026-12-08", [], {
      scheduleLabel: "Fiesta Morning Mass (08:00 PHT)",
    });
    const emptyDoc = await PDFDocument.load(emptyBytes);
    expect(emptyDoc.getPageCount()).toBe(1);

    const manyItems = Array.from({ length: 55 }, (_, i) => ({
      intentionType: i % 2 === 0 ? "THANKSGIVING" : "SOULS",
      offeredFor: `Intentions for Peña Family #${i + 1} with gift \u20B1500 & prayer 🙏 and an extra long dedication line that wraps smoothly`,
      requestedByName: `Doña María Clara ${i + 1}`,
      targetMassTime: i < 28 ? "06:30:00" : "08:00:00",
    }));

    const multiBytes = await generateMassIntentionSheetPdf("2026-12-08", manyItems, {
      scheduleLabel: "Sunday Feast Day (06:30 PHT)",
    });
    const multiDoc = await PDFDocument.load(multiBytes);
    expect(multiDoc.getPageCount()).toBeGreaterThan(1);
  });

  it("renders multi-page Financial Summary PDFs with Adjustments row without throwing", async () => {
    const pdfBytes = await generateFinancialReportPdf({
      fromDate: "2026-01-01",
      toDate: "2026-12-31",
      totals: {
        incomeCentavos: 250000,
        voidReversalCentavos: -10000,
        expenseCentavos: -40000,
        adjustmentCentavos: 5000,
        netCentavos: 205000,
        incomeFormatted: "PHP 2,500.00",
        voidReversalFormatted: "-PHP 100.00",
        expenseFormatted: "-PHP 400.00",
        adjustmentFormatted: "PHP 50.00",
        netFormatted: "PHP 2,050.00",
      },
      byFund: Array.from({ length: 45 }, (_, i) => ({
        fundId: `00000000-0000-7000-8000-${String(i).padStart(12, "0")}`,
        fundCode: `FND-${i + 1}`,
        fundName: `Parish Restoration Fund — Peñafrancia Chapel Wing #${i + 1} (Special Allocation)`,
        netCentavos: 10000,
        netFormatted: "PHP 100.00",
      })),
      byChannel: [
        {
          paymentChannel: "CASH",
          entryType: "INCOME",
          totalCentavos: 250000,
          totalFormatted: "PHP 2,500.00",
        },
      ],
    });

    const doc = await PDFDocument.load(pdfBytes);
    expect(doc.getPageCount()).toBeGreaterThan(1);
  });

  it("renders Official Receipt & Sacramental Certificate PDFs with long non-ASCII inputs safely", async () => {
    const orBytes = await generateOfficialReceiptPdf({
      orNumber: "LOC-2026-000123",
      issuedAt: new Date("2026-12-01T10:00:00Z"),
      payerName: "Sr. Niño Jesús Peñaflorida de la Cruz — Walk-In Offering \u20B11,000.00 🎉",
      fundName: "San Pedro Bautista Sanctuary & Belfry Preservation Fund — Phase II Construction",
      amountCentavos: 100000,
      paymentMethod: "CASH",
      sourceType: "DONATION",
      status: "ISSUED",
      verificationToken: "tok-verify-official-receipt-with-longer-identifier-string-12345",
    });
    const orDoc = await PDFDocument.load(orBytes);
    expect(orDoc.getPageCount()).toBeGreaterThanOrEqual(1);

    const certBytes = await generateSacramentalCertificatePdf({
      certificateNumber: "CLOC-2026-000045",
      sacramentType: "BAPTISM",
      subjectFullName: "Juan Niño Peña-Santos III 🌟",
      secondaryFullName: null,
      sacramentDate: "2026-05-12",
      celebrantName: "Rev. Fr. Emmanuel Mojica, OFM",
      bookNumber: "14",
      pageNumber: "88",
      lineNumber: "3",
      purpose:
        "Canonical requirement for Confirmation & Parish Marriage Preparation — Archdiocese of Manila / Diocese of Cubao 📝",
      issuedAt: new Date("2026-12-01T10:00:00Z"),
      status: "ISSUED",
      verificationToken: "tok-verify-certificate-with-longer-identifier-string-67890",
    });
    const certDoc = await PDFDocument.load(certBytes);
    expect(certDoc.getPageCount()).toBeGreaterThanOrEqual(1);
  });
});
