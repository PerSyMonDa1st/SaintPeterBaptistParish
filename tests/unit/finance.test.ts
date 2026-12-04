import { describe, expect, it } from "vitest";
import {
  formatPhp,
  MAX_CENTAVOS,
  parseNonNegativePesosToCentavos,
  parsePesosToCentavos,
} from "@/lib/finance/centavos";
import { computeDenominationsCentavos } from "@/lib/finance/denominations";
import { formatDocumentNumber } from "@/lib/finance/receipts";

describe("US1 Finance Unit Invariants", () => {
  it("parses and formats PHP centavos without floating point drift", () => {
    expect(parsePesosToCentavos("19.99")).toBe(1999);
    expect(parsePesosToCentavos("1,250.5")).toBe(125050);
    expect(parsePesosToCentavos(500)).toBe(50000);
    expect(parsePesosToCentavos(MAX_CENTAVOS / 100)).toBe(MAX_CENTAVOS);
    expect(formatPhp(125050)).toBe("PHP 1,250.50");
    expect(formatPhp(-5000)).toBe("-PHP 50.00");
    expect(() => parsePesosToCentavos("0.00")).toThrow();
    expect(() => parsePesosToCentavos("-10")).toThrow();
    expect(() => parsePesosToCentavos("1.234")).toThrow();
    expect(() => parsePesosToCentavos(String(MAX_CENTAVOS / 100 + 1))).toThrow();
  });

  it("supports zero and empty strings in parseNonNegativePesosToCentavos while enforcing MAX_CENTAVOS", () => {
    expect(parseNonNegativePesosToCentavos("")).toBe(0);
    expect(parseNonNegativePesosToCentavos("   ")).toBe(0);
    expect(parseNonNegativePesosToCentavos("0")).toBe(0);
    expect(parseNonNegativePesosToCentavos("0.00")).toBe(0);
    expect(parseNonNegativePesosToCentavos("12.34")).toBe(1234);
    expect(parseNonNegativePesosToCentavos(MAX_CENTAVOS / 100)).toBe(MAX_CENTAVOS);
    expect(() => parseNonNegativePesosToCentavos("-0.01")).toThrow();
    expect(() => parseNonNegativePesosToCentavos("1.234")).toThrow();
    expect(() => parseNonNegativePesosToCentavos(String(MAX_CENTAVOS / 100 + 1))).toThrow();
  });

  it("recomputes Mass offertory denomination totals accurately", () => {
    const total = computeDenominationsCentavos({
      "1000": 2,
      "500": 3,
      "100": 10,
      "20": 5,
      "0.25": 4,
    });
    expect(total).toBe(200000 + 150000 + 100000 + 10000 + 100);
    expect(() => computeDenominationsCentavos({ "999": 1 })).toThrow();
    expect(() => computeDenominationsCentavos({ "100": -1 })).toThrow();
  });

  it("formats origin-prefixed gapless OR and Certificate numbers", () => {
    expect(formatDocumentNumber("OR", "local", 2026, 1)).toBe("LOC-2026-000001");
    expect(formatDocumentNumber("OR", "cloud", 2026, 42)).toBe("WEB-2026-000042");
    expect(formatDocumentNumber("CERT", "local", 2026, 7)).toBe("CLOC-2026-000007");
    expect(formatDocumentNumber("CERT", "cloud", 2026, 12)).toBe("CWEB-2026-000012");
  });
});
