import { describe, expect, it } from "vitest";
import { hasCapability } from "@/lib/auth/rbac";
import {
  formatPriestTerm,
  formatStaffDisplayName,
  getStaffInitials,
  sortPriestsByPrecedence,
} from "@/lib/staff-identity";

describe("Staff & Clergy Identity Helpers", () => {
  it("formats staff display names with explicit honorifics without double-prefixing", () => {
    expect(formatStaffDisplayName("Emmanuel G. Mojica", "Rev. Fr.", "PARISH_PRIEST")).toBe(
      "Rev. Fr. Emmanuel G. Mojica"
    );
    expect(formatStaffDisplayName("Rev. Fr. Emmanuel G. Mojica", "Rev. Fr.", "PARISH_PRIEST")).toBe(
      "Rev. Fr. Emmanuel G. Mojica"
    );
    expect(formatStaffDisplayName("Fr. Juan Dela Cruz", "Rev. Fr.", "PARISH_PRIEST")).toBe(
      "Fr. Juan Dela Cruz"
    );
    expect(formatStaffDisplayName("Emmanuel G. Mojica", null, "PARISH_PRIEST")).toBe(
      "Rev. Fr. Emmanuel G. Mojica"
    );
    expect(formatStaffDisplayName("Maria Santos", "Ms.", "SECRETARY_STAFF")).toBe(
      "Ms. Maria Santos"
    );
    expect(formatStaffDisplayName("Maria Santos", null, "SECRETARY_STAFF")).toBe("Maria Santos");
  });

  it("computes initials after stripping clerical honorific prefixes", () => {
    expect(getStaffInitials("Rev. Fr. Emmanuel G. Mojica")).toBe("EM");
    expect(getStaffInitials("Fr. Jose Reyes")).toBe("JR");
    expect(getStaffInitials("Msgr. Pedro Santos")).toBe("PS");
    expect(getStaffInitials("SPBP Super Admin")).toBe("SA");
    expect(getStaffInitials("Maria")).toBe("MA");
  });

  it("formats priest assignment term ranges accurately", () => {
    expect(formatPriestTerm("2021", null, "CURRENT")).toBe("2021 – Present");
    expect(formatPriestTerm("Current Assignment", null, "CURRENT")).toBe("Current Assignment");
    expect(formatPriestTerm("2014", "2021", "PAST")).toBe("2014 – 2021");
    expect(formatPriestTerm("2008", null, "PAST")).toBe("2008");
  });

  it("sorts priests by explicit sortOrder first, then canonical clergy role precedence", () => {
    const sorted = sortPriestsByPrecedence([
      {
        id: "3",
        clergyRole: "PAROCHIAL_VICAR",
        sortOrder: 0,
        termStart: "2022",
        fullName: "Carlos Cruz",
      },
      {
        id: "1",
        clergyRole: "PARISH_PRIEST",
        sortOrder: 0,
        termStart: "2021",
        fullName: "Emmanuel Mojica",
      },
      {
        id: "2",
        clergyRole: "GUEST_PRIEST",
        sortOrder: 1,
        termStart: "2023",
        fullName: "Antonio Reyes",
      },
    ]);

    expect(sorted.map((p) => p.id)).toEqual(["1", "3", "2"]);
  });

  it("sorts priests within the same sortOrder and role by numeric termStart year descending", () => {
    const sorted = sortPriestsByPrecedence([
      {
        id: "old",
        clergyRole: "PAROCHIAL_VICAR",
        sortOrder: 1,
        termStart: "1999",
        fullName: "Fr. Old",
      },
      {
        id: "june-2023",
        clergyRole: "PAROCHIAL_VICAR",
        sortOrder: 1,
        termStart: "June 2023",
        fullName: "Fr. June",
      },
      {
        id: "jan-2025",
        clergyRole: "PAROCHIAL_VICAR",
        sortOrder: 1,
        termStart: "January 2025",
        fullName: "Fr. Jan",
      },
      {
        id: "y2024",
        clergyRole: "PAROCHIAL_VICAR",
        sortOrder: 1,
        termStart: "2024",
        fullName: "Fr. Mid",
      },
      {
        id: "undated",
        clergyRole: "PAROCHIAL_VICAR",
        sortOrder: 1,
        termStart: "Early Founding",
        fullName: "Fr. Undated",
      },
    ]);

    expect(sorted.map((p) => p.id)).toEqual([
      "jan-2025",
      "y2024",
      "june-2023",
      "old",
      "undated",
    ]);
  });

  it("grants priests:manage capability only to SUPER_ADMIN, PARISH_PRIEST, and SECRETARY_STAFF", () => {
    expect(hasCapability("SUPER_ADMIN", "priests:manage")).toBe(true);
    expect(hasCapability("PARISH_PRIEST", "priests:manage")).toBe(true);
    expect(hasCapability("SECRETARY_STAFF", "priests:manage")).toBe(true);
    expect(hasCapability("TREASURER_FINANCE", "priests:manage")).toBe(false);
    expect(hasCapability("MINISTRY_LEAD", "priests:manage")).toBe(false);
  });
});
