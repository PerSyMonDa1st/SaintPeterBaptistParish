import crypto from "node:crypto";
import mysql, { type RowDataPacket } from "mysql2/promise";
import { Pool as PgPool } from "pg";

export interface MirrorSummary {
  dryRun: boolean;
  registers: { baptism: number; confirmation: number; marriage: number; funeral: number };
  receipts: { upserted: number; voided: number; skippedZero: number };
  ledger: { income: number; expense: number };
}

export function deterministicUuid(key: string): string {
  const hash = crypto.createHash("sha256").update(key, "utf8").digest();
  // Format as RFC 4122 v5-like deterministic UUID
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function deterministicToken(key: string): string {
  return `cac_${crypto.createHash("sha256").update(key, "utf8").digest("hex").slice(0, 32)}`;
}

export function toCentavos(amount: number | string | null | undefined): number {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function normalizeLegacyIsoDate(raw: string | null | undefined): {
  date: string;
  dateMissing: boolean;
} {
  const s = String(raw ?? "").trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    if (Number(y) >= 1800 && Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return { date: s, dateMissing: false };
    }
  }
  const mmddMatch = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s);
  if (mmddMatch) {
    const [, m, d, y] = mmddMatch;
    if (Number(y) >= 1800 && Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return { date: `${y}-${m}-${d}`, dateMissing: false };
    }
  }
  return { date: "1900-01-01", dateMissing: true };
}

export function resolveRegisterCoords(
  sacramentType: string,
  legacyId: number,
  regNo: unknown,
  regPage: unknown,
  regLine: unknown,
  seenCoords: Set<string>
): { bookNumber: string; pageNumber: string; lineNumber: string } {
  const book =
    regNo !== null && regNo !== undefined && String(regNo).trim() !== "" && Number(regNo) !== 0
      ? String(regNo).trim().slice(0, 32)
      : "CAC";
  const page =
    regPage !== null && regPage !== undefined && String(regPage).trim() !== "" && Number(regPage) !== 0
      ? String(regPage).trim().slice(0, 32)
      : "0";
  let line =
    regLine !== null && regLine !== undefined && String(regLine).trim() !== "" && Number(regLine) !== 0
      ? String(regLine).trim().slice(0, 20)
      : `ID-${legacyId}`;

  const coordKey = `${sacramentType}|${book}|${page}|${line}`;
  if (seenCoords.has(coordKey)) {
    line = `${line}#${legacyId}`.slice(0, 32);
  }
  seenCoords.add(`${sacramentType}|${book}|${page}|${line}`);
  return { bookNumber: book, pageNumber: page, lineNumber: line };
}

export function resolveFundCodeForLegacyLine(
  kind: "inc" | "dis",
  code: string | null | undefined,
  subCode: number | null | undefined,
  codeItemNameId: number | null | undefined
): "GEN" | "BLDG" | "STIPEND" {
  const c = String(code ?? "").trim().toUpperCase();
  const sub = Number(subCode ?? 0);
  if (kind === "inc") {
    if (Number(codeItemNameId) === 7) return "STIPEND";
    if (c === "VIII" || ((c === "VI" || c === "X") && sub === 2)) return "BLDG";
    return "GEN";
  }
  if (c === "VIII" || (c === "X" && sub === 2)) return "BLDG";
  return "GEN";
}

export async function runParishDbMirror(options: {
  parishDbUrl: string;
  targetPgUrl: string;
  dryRun?: boolean;
}): Promise<MirrorSummary> {
  const dryRun = Boolean(options.dryRun);
  const myConn = await mysql.createConnection({
    uri: options.parishDbUrl,
    dateStrings: true,
    decimalNumbers: true,
  });
  const pgPool = new PgPool({ connectionString: options.targetPgUrl, max: 4 });

  const summary: MirrorSummary = {
    dryRun,
    registers: { baptism: 0, confirmation: 0, marriage: 0, funeral: 0 },
    receipts: { upserted: 0, voided: 0, skippedZero: 0 },
    ledger: { income: 0, expense: 0 },
  };

  try {
    const fundRes = await pgPool.query<{ id: string; code: string }>(
      "SELECT id, code FROM funds WHERE is_active = true"
    );
    const fundByCode = new Map(fundRes.rows.map((r) => [r.code.toUpperCase(), r.id]));
    const fallbackFundId = fundByCode.get("GEN") ?? fundRes.rows[0]?.id;
    if (!fallbackFundId) {
      throw new Error("Target Postgres has no active rows in `funds`. Run db:seed first.");
    }
    const pickFund = (code: "GEN" | "BLDG" | "STIPEND") => fundByCode.get(code) ?? fallbackFundId;

    const staffRes = await pgPool.query<{ id: string }>(
      "SELECT id FROM staff_users ORDER BY CASE WHEN role = 'SUPER_ADMIN' THEN 0 ELSE 1 END, created_at ASC LIMIT 1"
    );
    const systemStaffId = staffRes.rows[0]?.id;
    if (!systemStaffId) {
      throw new Error("Target Postgres has no rows in `staff_users`. Run db:seed first.");
    }

    // Read-only queries against MariaDB parishdb
    const [bapRows] = await myConn.query<RowDataPacket[]>("SELECT * FROM baptism ORDER BY id ASC");
    const [conRows] = await myConn.query<RowDataPacket[]>("SELECT * FROM confirmation ORDER BY id ASC");
    const [marRows] = await myConn.query<RowDataPacket[]>("SELECT * FROM marriage ORDER BY id ASC");
    const [deaRows] = await myConn.query<RowDataPacket[]>("SELECT * FROM death ORDER BY id ASC");

    const [receiptRows] = await myConn.query<RowDataPacket[]>(
      `SELECT u.ID, u.parCode, u.date, u.receipt, COALESCE(u.donor,'') AS donor,
              COALESCE(SUM(i.amount),0) AS totalAmount,
              MAX(CASE WHEN i.codeItemNameID = 7 THEN 1 ELSE 0 END) AS hasMassStipend,
              MIN(i.code) AS primaryCode
       FROM usedreceipt u
       LEFT JOIN tblincome i ON i.usedreceiptID = u.ID
       WHERE u.receipt > 0
       GROUP BY u.ID, u.parCode, u.date, u.receipt, u.donor
       ORDER BY u.receipt ASC, u.ID ASC`
    );

    const [incRows] = await myConn.query<RowDataPacket[]>(
      `SELECT i.ID, i.usedreceiptID, u.receipt, u.date, COALESCE(u.donor,'') AS donor,
              i.code, i.codeItemNameID, ci.subCode, COALESCE(ci.codeItemName,'') AS codeItemName,
              COALESCE(i.particulars,'') AS particulars, COALESCE(i.amount,0) AS amount
       FROM tblincome i
       INNER JOIN usedreceipt u ON u.ID = i.usedreceiptID
       LEFT JOIN tblcodeitems ci ON ci.ID = i.codeItemNameID
       WHERE u.receipt > 0
       ORDER BY i.ID ASC`
    );

    const [disRows] = await myConn.query<RowDataPacket[]>(
      `SELECT d.ID, d.usedvoucherID, v.voucher, v.date, COALESCE(v.payee,'') AS payee,
              d.code, d.codeItemNameID, ci.subCode, COALESCE(ci.codeItemName,'') AS codeItemName,
              COALESCE(d.particulars,'') AS particulars, COALESCE(d.amount,0) AS amount
       FROM tbldisburse d
       INNER JOIN usedvoucher v ON v.ID = d.usedvoucherID
       LEFT JOIN tblcodeitems ci ON ci.ID = d.codeItemNameID
       WHERE v.voucher > 0
       ORDER BY d.ID ASC`
    );

    // Preload existing register coords & OR numbers so re-runs stay idempotent
    const [existingCoordsRes, existingOrRes] = await Promise.all([
      pgPool.query<{
        id: string;
        sacrament_type: string;
        book_number: string;
        page_number: string;
        line_number: string;
      }>("SELECT id, sacrament_type, book_number, page_number, line_number FROM sacramental_registers"),
      pgPool.query<{ id: string; or_number: string }>("SELECT id, or_number FROM official_receipts"),
    ]);

    const seenCoords = new Set<string>();
    const existingCoordById = new Map<
      string,
      { bookNumber: string; pageNumber: string; lineNumber: string }
    >();
    for (const r of existingCoordsRes.rows) {
      existingCoordById.set(r.id, {
        bookNumber: r.book_number,
        pageNumber: r.page_number,
        lineNumber: r.line_number,
      });
      seenCoords.add(`${r.sacrament_type}|${r.book_number}|${r.page_number}|${r.line_number}`);
    }

    const seenOrNumbers = new Set<string>();
    const existingOrById = new Map<string, string>();
    for (const r of existingOrRes.rows) {
      existingOrById.set(r.id, r.or_number);
      seenOrNumbers.add(r.or_number);
    }

    const pgClient = await pgPool.connect();
    try {
      if (!dryRun) await pgClient.query("BEGIN");

      const upsertRegister = async (entry: {
        sacramentType: "BAPTISM" | "CONFIRMATION" | "MARRIAGE" | "FUNERAL";
        legacyId: number;
        regNo: unknown;
        regPage: unknown;
        regLine: unknown;
        rawDate: string | null | undefined;
        subjectFullName: string;
        secondaryFullName: string | null;
        celebrantName: string;
        canonicalData: Record<string, unknown>;
      }) => {
        const id = deterministicUuid(`caceres:reg:${entry.sacramentType}:${entry.legacyId}`);
        const { date, dateMissing } = normalizeLegacyIsoDate(entry.rawDate);
        const coords =
          existingCoordById.get(id) ??
          resolveRegisterCoords(
            entry.sacramentType,
            entry.legacyId,
            entry.regNo,
            entry.regPage,
            entry.regLine,
            seenCoords
          );

        const subject = (entry.subjectFullName || `Legacy Record #${entry.legacyId}`).trim().slice(0, 200);
        const secondary = entry.secondaryFullName?.trim()
          ? entry.secondaryFullName.trim().slice(0, 200)
          : null;
        const celebrant = (entry.celebrantName || "Parish Minister").trim().slice(0, 160);
        const canonical = {
          ...entry.canonicalData,
          source: "caceressys",
          legacyId: entry.legacyId,
          dateMissing,
        };

        if (!dryRun) {
          await pgClient.query(
            `INSERT INTO sacramental_registers (
               id, sacrament_type, book_number, page_number, line_number,
               sacrament_date, subject_full_name, secondary_full_name, celebrant_name,
               canonical_data, recorded_by, origin_node
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,'local')
             ON CONFLICT (id) DO UPDATE SET
               sacrament_date = EXCLUDED.sacrament_date,
               subject_full_name = EXCLUDED.subject_full_name,
               secondary_full_name = EXCLUDED.secondary_full_name,
               celebrant_name = EXCLUDED.celebrant_name,
               canonical_data = EXCLUDED.canonical_data`,
            [
              id,
              entry.sacramentType,
              coords.bookNumber,
              coords.pageNumber,
              coords.lineNumber,
              date,
              subject,
              secondary,
              celebrant,
              JSON.stringify(canonical),
              systemStaffId,
            ]
          );
        }
      };

      for (const r of bapRows) {
        await upsertRegister({
          sacramentType: "BAPTISM",
          legacyId: Number(r.id),
          regNo: r.reg_no,
          regPage: r.reg_page,
          regLine: r.reg_line,
          rawDate: r.bapdate,
          subjectFullName: String(r.fullName ?? ""),
          secondaryFullName: null,
          celebrantName: String(r.minister ?? ""),
          canonicalData: {
            father: r.father ?? null,
            mother: r.mother ?? null,
            bornIn: r.bornin ?? null,
            birthDate: r.birthdate ?? null,
            sponsor1: r.sponsor_1 ?? null,
            sponsor2: r.sponsor_2 ?? null,
            remarks: r.remarks ?? null,
          },
        });
        summary.registers.baptism += 1;
      }

      for (const r of conRows) {
        await upsertRegister({
          sacramentType: "CONFIRMATION",
          legacyId: Number(r.id),
          regNo: r.reg_no,
          regPage: r.reg_page,
          regLine: r.reg_line,
          rawDate: r.confirmDate,
          subjectFullName: String(r.fullName ?? ""),
          secondaryFullName: null,
          celebrantName: String(r.minister ?? ""),
          canonicalData: {
            father: r.father ?? null,
            mother: r.mother ?? null,
            sponsor1: r.sponsor_1 ?? null,
            sponsor2: r.sponsor_2 ?? null,
            remarks: r.remarks ?? null,
          },
        });
        summary.registers.confirmation += 1;
      }

      for (const r of marRows) {
        await upsertRegister({
          sacramentType: "MARRIAGE",
          legacyId: Number(r.id),
          regNo: r.reg_no,
          regPage: r.reg_page,
          regLine: r.reg_line,
          rawDate: r.marriageDate,
          subjectFullName: String(r.groom ?? ""),
          secondaryFullName: String(r.bride ?? ""),
          celebrantName: String(r.minister ?? ""),
          canonicalData: {
            groomAge: r.groomAge ?? null,
            groomFather: r.groomFather ?? null,
            groomMother: r.groomMother ?? null,
            brideAge: r.brideAge ?? null,
            brideFather: r.brideFather ?? null,
            brideMother: r.brideMother ?? null,
            sponsor1: r.sponsor_1 ?? null,
            sponsor2: r.sponsor_2 ?? null,
            remarks: r.remarks ?? null,
          },
        });
        summary.registers.marriage += 1;
      }

      for (const r of deaRows) {
        await upsertRegister({
          sacramentType: "FUNERAL",
          legacyId: Number(r.id),
          regNo: r.reg_no,
          regPage: r.reg_page,
          regLine: null,
          rawDate: r.burialDate || r.deathDate,
          subjectFullName: String(r.fullName ?? ""),
          secondaryFullName: r.marriedto ? String(r.marriedto) : null,
          celebrantName: "Parish Minister",
          canonicalData: {
            residence: r.residence ?? null,
            status: r.status ?? null,
            age: r.age ?? null,
            father: r.father ?? null,
            mother: r.mother ?? null,
            deathDate: r.deathDate ?? null,
            burialDate: r.burialDate ?? null,
            cemetery: r.cemetery ?? null,
            cause: r.cause ?? null,
            sacrament: r.sacrament ?? null,
            remarks: r.remarks ?? null,
          },
        });
        summary.registers.funeral += 1;
      }

      // Official Receipts (append-only safe: never DELETE; void if amount became 0)
      for (const r of receiptRows) {
        const legacyId = Number(r.ID);
        const id = deterministicUuid(`caceres:ar:${legacyId}`);
        const amountCentavos = toCentavos(r.totalAmount);
        if (amountCentavos <= 0) {
          if (!dryRun) {
            const upd = await pgClient.query(
              "UPDATE official_receipts SET status = 'VOIDED' WHERE id = $1 AND status != 'VOIDED'",
              [id]
            );
            if (upd.rowCount && upd.rowCount > 0) summary.receipts.voided += 1;
            else summary.receipts.skippedZero += 1;
          } else {
            summary.receipts.skippedZero += 1;
          }
          continue;
        }

        const { date } = normalizeLegacyIsoDate(r.date);
        const issuedAt = `${date}T08:00:00+08:00`;
        let orNumber = existingOrById.get(id) ?? `CAC-AR-${r.receipt}`.slice(0, 32);
        if (!existingOrById.has(id)) {
          if (seenOrNumbers.has(orNumber)) {
            orNumber = `CAC-AR-${r.receipt}-${legacyId}`.slice(0, 32);
          }
          seenOrNumbers.add(orNumber);
        }

        const verificationToken = deterministicToken(`caceres:ar:${legacyId}`);
        const sourceType = Number(r.hasMassStipend) === 1 ? "MASS_INTENTION" : "DONATION";
        const fundId = pickFund(
          Number(r.hasMassStipend) === 1
            ? "STIPEND"
            : String(r.primaryCode ?? "").toUpperCase() === "VIII"
              ? "BLDG"
              : "GEN"
        );
        const payerName = (String(r.donor ?? "").trim() || "Walk-in Donor").slice(0, 160);

        if (!dryRun) {
          await pgClient.query(
            `INSERT INTO official_receipts (
               id, or_number, origin_node, verification_token, source_type, source_id,
               fund_id, payer_name, amount_centavos, payment_method, issued_by, issued_at, status
             ) VALUES ($1,$2,'local',$3,$4,$1,$5,$6,$7,'CASH',$8,$9,'ISSUED')
             ON CONFLICT (id) DO UPDATE SET
               payer_name = EXCLUDED.payer_name,
               amount_centavos = EXCLUDED.amount_centavos,
               issued_at = EXCLUDED.issued_at,
               status = 'ISSUED'`,
            [id, orNumber, verificationToken, sourceType, fundId, payerName, amountCentavos, systemStaffId, issuedAt]
          );
        }
        summary.receipts.upserted += 1;
      }

      // Ledger Entries — Income
      for (const l of incRows) {
        const legacyId = Number(l.ID);
        const id = deterministicUuid(`caceres:inc:${legacyId}`);
        const refId = deterministicUuid(`caceres:ar:${Number(l.usedreceiptID)}`);
        const { date } = normalizeLegacyIsoDate(l.date);
        const amountCentavos = toCentavos(l.amount);
        const fundId = pickFund(resolveFundCodeForLegacyLine("inc", l.code, l.subCode, l.codeItemNameID));
        const category = `CACERES_${String(l.code ?? "GEN").trim().toUpperCase()}`.slice(0, 48);
        const desc = `[AR #${l.receipt}] ${String(l.donor || "Donor").trim()} — ${String(l.particulars || l.codeItemName || "Receipt").trim()}`;

        if (!dryRun) {
          await pgClient.query(
            `INSERT INTO ledger_entries (
               id, entry_date, entry_type, category, fund_id, payment_channel,
               amount_centavos, reference_type, reference_id, description, recorded_by, origin_node
             ) VALUES ($1,$2,'INCOME',$3,$4,'WALK_IN_CASH',$5,'OFFICIAL_RECEIPT',$6,$7,$8,'local')
             ON CONFLICT (id) DO UPDATE SET
               entry_date = EXCLUDED.entry_date,
               category = EXCLUDED.category,
               fund_id = EXCLUDED.fund_id,
               amount_centavos = EXCLUDED.amount_centavos,
               description = EXCLUDED.description`,
            [id, date, category, fundId, amountCentavos, refId, desc, systemStaffId]
          );
        }
        summary.ledger.income += 1;
      }

      // Ledger Entries — Expense
      for (const d of disRows) {
        const legacyId = Number(d.ID);
        const id = deterministicUuid(`caceres:dis:${legacyId}`);
        const refId = deterministicUuid(`caceres:cv:${Number(d.usedvoucherID)}`);
        const { date } = normalizeLegacyIsoDate(d.date);
        const amountCentavos = toCentavos(d.amount);
        const fundId = pickFund(resolveFundCodeForLegacyLine("dis", d.code, d.subCode, d.codeItemNameID));
        const category = `CACERES_DIS_${String(d.code ?? "GEN").trim().toUpperCase()}`.slice(0, 48);
        const desc = `[CV #${d.voucher}] ${String(d.payee || "Payee").trim()} — ${String(d.particulars || d.codeItemName || "Disbursement").trim()}`;

        if (!dryRun) {
          await pgClient.query(
            `INSERT INTO ledger_entries (
               id, entry_date, entry_type, category, fund_id, payment_channel,
               amount_centavos, reference_type, reference_id, description, recorded_by, origin_node
             ) VALUES ($1,$2,'EXPENSE',$3,$4,'WALK_IN_CASH',$5,'CASH_VOUCHER',$6,$7,$8,'local')
             ON CONFLICT (id) DO UPDATE SET
               entry_date = EXCLUDED.entry_date,
               category = EXCLUDED.category,
               fund_id = EXCLUDED.fund_id,
               amount_centavos = EXCLUDED.amount_centavos,
               description = EXCLUDED.description`,
            [id, date, category, fundId, amountCentavos, refId, desc, systemStaffId]
          );
        }
        summary.ledger.expense += 1;
      }

      if (!dryRun) await pgClient.query("COMMIT");
    } catch (err) {
      if (!dryRun) await pgClient.query("ROLLBACK");
      throw err;
    } finally {
      pgClient.release();
    }

    return summary;
  } finally {
    await myConn.end();
    await pgPool.end();
  }
}
