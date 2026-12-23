import { describe, expect, it } from "vitest";
import {
  deterministicUuid,
  normalizeLegacyIsoDate,
  resolveFundCodeForLegacyLine,
  resolveRegisterCoords,
  toCentavos,
} from "@/lib/office/mirror";

describe("parishdb -> Postgres mirror helpers", () => {
  it("produces stable deterministic UUIDs across re-runs", () => {
    const a = deterministicUuid("caceres:ar:604");
    const b = deterministicUuid("caceres:ar:604");
    const c = deterministicUuid("caceres:ar:605");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("converts PHP peso amounts to exact integer centavos", () => {
    expect(toCentavos("123.45")).toBe(12345);
    expect(toCentavos(19.99)).toBe(1999);
    expect(toCentavos(null)).toBe(0);
  });

  it("normalizes both YYYY-MM-DD and MM-DD-YYYY dates and flags invalid dates", () => {
    expect(normalizeLegacyIsoDate("12-22-2026")).toEqual({ date: "2026-12-22", dateMissing: false });
    expect(normalizeLegacyIsoDate("2026-05-01")).toEqual({ date: "2026-05-01", dateMissing: false });
    expect(normalizeLegacyIsoDate("0000-00-00")).toEqual({ date: "1900-01-01", dateMissing: true });
    expect(normalizeLegacyIsoDate(null)).toEqual({ date: "1900-01-01", dateMissing: true });
  });

  it("deduplicates colliding or empty sacramental register coordinates", () => {
    const seen = new Set<string>();
    const first = resolveRegisterCoords("BAPTISM", 1, 4, 12, 3, seen);
    const dup = resolveRegisterCoords("BAPTISM", 2, 4, 12, 3, seen);
    const missing = resolveRegisterCoords("BAPTISM", 9, null, 0, null, seen);
    expect(first).toEqual({ bookNumber: "4", pageNumber: "12", lineNumber: "3" });
    expect(dup).toEqual({ bookNumber: "4", pageNumber: "12", lineNumber: "3#2" });
    expect(missing).toEqual({ bookNumber: "CAC", pageNumber: "0", lineNumber: "ID-9" });
  });

  it("maps CaceresSys account codes to SPBP funds", () => {
    expect(resolveFundCodeForLegacyLine("inc", "I", 1, 7)).toBe("STIPEND");
    expect(resolveFundCodeForLegacyLine("inc", "VIII", 1, 50)).toBe("BLDG");
    expect(resolveFundCodeForLegacyLine("inc", "VI", 2, 51)).toBe("BLDG");
    expect(resolveFundCodeForLegacyLine("inc", "I", 2, 8)).toBe("GEN");
    expect(resolveFundCodeForLegacyLine("dis", "VIII", 1, 73)).toBe("BLDG");
    expect(resolveFundCodeForLegacyLine("dis", "III", 4, 29)).toBe("GEN");
  });
});
