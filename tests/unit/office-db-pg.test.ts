import { describe, expect, it } from "vitest";
import { remapPgRow, translateOfficeSqlToPg } from "@/lib/office/db";

describe("translateOfficeSqlToPg", () => {
  it("strips backticks, qualifies office tables, and numbers placeholders", () => {
    const mysqlSql =
      "SELECT `ID`, `fullName` FROM `baptism` WHERE COALESCE(`fullName`, '') LIKE ? ORDER BY `fullName` ASC LIMIT 80";
    const pgSql = translateOfficeSqlToPg(mysqlSql);
    expect(pgSql).toBe(
      "SELECT ID, fullName FROM office_mirror.baptism WHERE COALESCE(fullName, '') ILIKE $1 ORDER BY fullName ASC LIMIT 80"
    );
  });

  it("handles JOINs, DATE_FORMAT, GROUP_CONCAT, and ignores ? inside quotes", () => {
    const backupSql =
      "SELECT DATE_FORMAT(date, '%M %d, %Y - %h:%i %p') AS formatted FROM tblbackup ORDER BY id DESC LIMIT 1";
    expect(translateOfficeSqlToPg(backupSql)).toBe(
      "SELECT TO_CHAR(date, 'FMMonth DD, YYYY - HH12:MI AM') AS formatted FROM office_mirror.tblbackup ORDER BY id DESC LIMIT 1"
    );

    const ledgerSql =
      "SELECT u.ID, COALESCE(GROUP_CONCAT(DISTINCT i.particulars SEPARATOR '; '),'') AS particulars FROM usedreceipt u LEFT JOIN tblincome i ON i.usedreceiptID = u.ID WHERE u.parCode = ? AND u.donor != '?' AND u.date LIKE ?";
    const out = translateOfficeSqlToPg(ledgerSql);
    expect(out).toContain("STRING_AGG(DISTINCT i.particulars, '; ')");
    expect(out).toContain("FROM office_mirror.usedreceipt u LEFT JOIN office_mirror.tblincome i");
    expect(out).toContain("WHERE u.parCode = $1 AND u.donor != '?' AND u.date ILIKE $2");
  });

  it("does not double-qualify already qualified tables or touch unknown tables", () => {
    expect(translateOfficeSqlToPg("SELECT * FROM office_mirror.tblcode")).toBe(
      "SELECT * FROM office_mirror.tblcode"
    );
    expect(translateOfficeSqlToPg("SELECT * FROM information_schema.tables")).toBe(
      "SELECT * FROM information_schema.tables"
    );
  });
});

describe("remapPgRow", () => {
  it("remaps lowercase PG keys to canonical CaceresSys casing and parses numeric strings", () => {
    const row = remapPgRow({
      id: 42,
      parcode: "spbp",
      parname: "San Pedro Bautista Parish",
      arstart: 100,
      genfund: "15250.50",
      codename: "Mass Stipend",
      codeitemnameid: 7,
      total: "1234.56",
      fullname: "Juan Dela Cruz",
    });

    expect(row).toEqual({
      id: 42,
      ID: 42,
      parCode: "spbp",
      parName: "San Pedro Bautista Parish",
      arStart: 100,
      genFund: 15250.5,
      codeName: "Mass Stipend",
      codeItemNameID: 7,
      total: 1234.56,
      fullName: "Juan Dela Cruz",
    });
  });

  it("preserves explicit ID alias without overriding", () => {
    const row = remapPgRow({ ID: 9, amt: "50.00" });
    expect(row).toEqual({ ID: 9, amt: 50 });
  });
});
