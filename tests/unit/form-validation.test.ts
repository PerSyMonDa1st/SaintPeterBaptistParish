import { describe, expect, it } from "vitest";
import {
  formatFileSize,
  isDateNotInPast,
  isValidApproxYear,
  isValidBankRef,
  isValidEmail,
  isValidFlexiblePhone,
  isValidIsoDate,
  isValidPersonName,
  isValidPhone,
  isValidPortraitUrl,
  isValidTimeHhMm,
  isValidTrackingCode,
  omitFieldError,
  parseApiFormError,
  parseNonNegativeCentavos,
  parsePositiveCentavos,
  sanitizePhMobileInput,
  validateAttachmentFile,
} from "@/lib/form-validation";

describe("form-validation helpers", () => {
  it("validates emails properly", () => {
    expect(isValidEmail("juan@example.com")).toBe(true);
    expect(isValidEmail("  maria.santos@parish.org.ph  ")).toBe(true);
    expect(isValidEmail("invalid-email")).toBe(false);
    expect(isValidEmail("user@localhost")).toBe(false);
    expect(isValidEmail("")).toBe(false);
  });

  it("enforces Philippine 11-digit mobile numbers starting with 09 and sanitizes input", () => {
    expect(isValidPhone("09171234567")).toBe(true);
    expect(isValidPhone("  09998887777  ")).toBe(true);
    expect(isValidPhone("08171234567")).toBe(false);
    expect(isValidPhone("0917123456")).toBe(false); // 10 digits
    expect(isValidPhone("091712345678")).toBe(false); // 12 digits
    expect(isValidPhone("+639171234567")).toBe(false);
    expect(isValidPhone("0917-123-4567")).toBe(false);
    expect(isValidPhone("abcde")).toBe(false);

    expect(sanitizePhMobileInput("0917-123-4567")).toBe("09171234567");
    expect(sanitizePhMobileInput("09171234567999")).toBe("09171234567");
    expect(sanitizePhMobileInput("abc0917xyz")).toBe("0917");
  });

  it("validates human person names with Unicode letters and rejects digits or symbols", () => {
    expect(isValidPersonName("Juan Dela Cruz")).toBe(true);
    expect(isValidPersonName("María Peña-Santos, Jr.")).toBe(false); // comma not allowed
    expect(isValidPersonName("Ma. Peña-O'Connor")).toBe(true);
    expect(isValidPersonName("Sr. Niño")).toBe(true);
    expect(isValidPersonName("12345")).toBe(false);
    expect(isValidPersonName("Juan 123")).toBe(false);
    expect(isValidPersonName("...")).toBe(false);
    expect(isValidPersonName("A")).toBe(false);
    expect(isValidPersonName("A.")).toBe(false); // only 1 letter
  });

  it("parses positive and non-negative centavos safely including custom minimum", () => {
    expect(parsePositiveCentavos("100")).toBe(10000);
    expect(parsePositiveCentavos(" 250.50 ")).toBe(25050);
    expect(parsePositiveCentavos("0.50")).toBe(50);
    expect(parsePositiveCentavos("0.50", 100)).toBeNull();
    expect(parsePositiveCentavos("1.00", 100)).toBe(100);
    expect(parsePositiveCentavos("0")).toBeNull();
    expect(parsePositiveCentavos("-10")).toBeNull();
    expect(parsePositiveCentavos("abc")).toBeNull();
    expect(parsePositiveCentavos("")).toBeNull();

    expect(parseNonNegativeCentavos("")).toBe(0);
    expect(parseNonNegativeCentavos("   ")).toBe(0);
    expect(parseNonNegativeCentavos("0")).toBe(0);
    expect(parseNonNegativeCentavos("500")).toBe(50000);
    expect(parseNonNegativeCentavos("-1")).toBeNull();
    expect(parseNonNegativeCentavos("NaN")).toBeNull();
  });

  it("validates real calendar dates, past dates, HH:mm times, bank refs, tracking codes, and years", () => {
    expect(isValidIsoDate("2026-12-25")).toBe(true);
    expect(isValidIsoDate("2024-02-29")).toBe(true);
    expect(isValidIsoDate("2025-02-29")).toBe(false);
    expect(isValidIsoDate("2026-02-30")).toBe(false);
    expect(isValidIsoDate("12/25/2026")).toBe(false);

    expect(isDateNotInPast("2026-12-04", "2026-12-04")).toBe(true);
    expect(isDateNotInPast("2026-12-05", "2026-12-04")).toBe(true);
    expect(isDateNotInPast("2026-12-03", "2026-12-04")).toBe(false);
    expect(isDateNotInPast("2026-02-30", "2026-12-04")).toBe(false);

    expect(isValidTimeHhMm("09:00")).toBe(true);
    expect(isValidTimeHhMm("23:59")).toBe(true);
    expect(isValidTimeHhMm("24:00")).toBe(false);
    expect(isValidTimeHhMm("9:00")).toBe(false);

    expect(isValidBankRef("GCASH-998123")).toBe(true);
    expect(isValidBankRef("123")).toBe(false);
    expect(isValidBankRef("REF@#$")).toBe(false);

    expect(isValidTrackingCode("SPBP-2026-ABCD-1234")).toBe(true);
    expect(isValidTrackingCode("AB12")).toBe(false);
    expect(isValidTrackingCode("SPBP 1234")).toBe(false);

    expect(isValidApproxYear("2005", 2026)).toBe(true);
    expect(isValidApproxYear("1899", 2026)).toBe(false);
    expect(isValidApproxYear("2027", 2026)).toBe(false);
    expect(isValidApproxYear("205", 2026)).toBe(false);
  });

  it("formats byte sizes cleanly", () => {
    expect(formatFileSize(0)).toBe("0 B");
    expect(formatFileSize(840)).toBe("840 B");
    expect(formatFileSize(128 * 1024)).toBe("128 KB");
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe("2.5 MB");
  });

  it("validates attachment files including extension fallback and size bounds", () => {
    const msgs = {
      required: "Required",
      empty: "Empty",
      tooLarge: "Too large",
      invalidType: "Invalid type",
    };

    expect(
      validateAttachmentFile(null, { required: true, maxBytes: 1024, messages: msgs })
    ).toBe("Required");
    expect(
      validateAttachmentFile(null, { required: false, maxBytes: 1024, messages: msgs })
    ).toBeNull();

    const emptyFile = new File([], "slip.png", { type: "image/png" });
    expect(
      validateAttachmentFile(emptyFile, { required: true, maxBytes: 1024, messages: msgs })
    ).toBe("Empty");

    const bigFile = new File(["x".repeat(2048)], "slip.png", { type: "image/png" });
    expect(
      validateAttachmentFile(bigFile, { required: true, maxBytes: 1024, messages: msgs })
    ).toBe("Too large");

    const badFile = new File(["hello"], "notes.txt", { type: "text/plain" });
    expect(
      validateAttachmentFile(badFile, { required: true, maxBytes: 1024, messages: msgs })
    ).toBe("Invalid type");

    const extFallback = new File(["%PDF-1.4"], "receipt.PDF", { type: "" });
    expect(
      validateAttachmentFile(extFallback, { required: true, maxBytes: 1024, messages: msgs })
    ).toBeNull();

    const validWebp = new File(["webp"], "slip.webp", { type: "image/webp" });
    expect(
      validateAttachmentFile(validWebp, { required: true, maxBytes: 1024, messages: msgs })
    ).toBeNull();
  });

  it("maps server Zod errors and localized field messages", () => {
    const parsed = parseApiFormError<"email" | "amount">(
      {
        error: "Validation failed",
        details: {
          donorEmail: ["Invalid email"],
          amountCentavos: ["Number must be greater than 0"],
        },
      },
      {
        fallback: "Submission failed",
        validationFallback: "Please fix highlighted fields.",
        fieldMap: {
          donorEmail: "email",
          amountCentavos: "amount",
        },
        fieldMessages: {
          email: "Pakilaog nin tamang email.",
        },
      }
    );

    expect(parsed.formError).toBe("Please fix highlighted fields.");
    expect(parsed.fieldErrors).toEqual({
      email: "Pakilaog nin tamang email.",
      amount: "Number must be greater than 0",
    });

    const nonValidation = parseApiFormError(
      { error: "Selected fund not found or inactive" },
      { fallback: "Submission failed", validationFallback: "Fix fields" }
    );
    expect(nonValidation.formError).toBe("Selected fund not found or inactive");
    expect(nonValidation.fieldErrors).toEqual({});
  });

  it("supports omitFieldError, flexible admin phones, and priest portrait URLs", () => {
    const initial = { email: "Required", amount: "Invalid" };
    expect(omitFieldError(initial, "notes" as keyof typeof initial)).toBe(initial);
    expect(omitFieldError(initial, "email")).toEqual({ amount: "Invalid" });

    expect(isValidFlexiblePhone("09171234567")).toBe(true);
    expect(isValidFlexiblePhone("+63 917 888 0909")).toBe(true);
    expect(isValidFlexiblePhone("(054) 123-4567")).toBe(true);
    expect(isValidFlexiblePhone("1234")).toBe(false);
    expect(isValidFlexiblePhone("call me 09171")).toBe(false);
    expect(isValidFlexiblePhone("+63 " + "9".repeat(40))).toBe(false);

    expect(isValidPortraitUrl("/images/fr-danilo.jpg")).toBe(true);
    expect(isValidPortraitUrl("https://cdn.example.com/priest.webp")).toBe(true);
    expect(isValidPortraitUrl("http://cdn.example.com/priest.webp")).toBe(false);
    expect(isValidPortraitUrl("/images/../secret.png")).toBe(false);
    expect(isValidPortraitUrl("/images/%2e%2e/secret.png")).toBe(false);
    expect(isValidPortraitUrl("javascript:alert(1)")).toBe(false);
    expect(isValidPortraitUrl("")).toBe(false);
    expect(isValidPortraitUrl("https://example.com/" + "a".repeat(250))).toBe(false);
  });
});
