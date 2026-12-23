import { describe, expect, it } from "vitest";
import { md5Hex } from "@/lib/office/hash";
import {
  formatPeso,
  formatTime12Hour,
  getRoleHomePath,
  isoToMmddyyyy,
  mmddyyyyToIso,
  normalizeTimeTo24,
  parseMoneyInput,
  previousMonthMmYyyy,
} from "@/lib/office/utils";

describe("office utilities", () => {
  it("matches PHP md5() output for legacy parishdb.admin passwords", () => {
    expect(md5Hex("hello")).toBe("5d41402abc4b2a76b9719d911017c592");
  });

  it("converts between ISO and parishdb MM-DD-YYYY dates", () => {
    expect(isoToMmddyyyy("2026-12-22")).toBe("12-22-2026");
    expect(mmddyyyyToIso("12-22-2026")).toBe("2026-12-22");
    expect(previousMonthMmYyyy("2026-01")).toBe("12-2025");
    expect(previousMonthMmYyyy("2026-12")).toBe("11-2026");
  });

  it("normalizes and formats Mass schedule times", () => {
    expect(normalizeTimeTo24("6:00 AM")).toBe("06:00");
    expect(normalizeTimeTo24("5:30 PM")).toBe("17:30");
    expect(normalizeTimeTo24("12:00 AM")).toBe("00:00");
    expect(formatTime12Hour("17:30")).toBe("5:30 PM");
    expect(formatTime12Hour("06:00")).toBe("6:00 AM");
  });

  it("formats and parses Philippine peso amounts accurately", () => {
    expect(formatPeso(1250.5)).toBe("₱1,250.50");
    expect(parseMoneyInput("₱1,250.50")).toBe(1250.5);
    expect(parseMoneyInput("500")).toBe(500);
  });

  it("routes each legacy admin position to the matching portal", () => {
    expect(getRoleHomePath("oeconomus")).toBe("/office/oeconomus");
    expect(getRoleHomePath("Parish Priest")).toBe("/office/priest");
    expect(getRoleHomePath("Secretary")).toBe("/office/transactions/receipts");
  });
});
