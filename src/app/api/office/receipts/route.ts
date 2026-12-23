import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { NextRequest, NextResponse } from "next/server";
import { execSql, getOfficeErrorStatus, queryRows, withTableLock } from "@/lib/office/db";
import { requireOfficeUser } from "@/lib/office/session";
import {
  formatTime12Hour,
  isoToMmddyyyy,
  normalizeTimeTo24,
  parseMoneyInput,
  toManilaDateMMDDYYYY,
  toManilaMonthYYYYMM,
} from "@/lib/office/utils";

interface ReceiptLineRow {
  ID: number;
  usedreceiptID: number;
  code: string;
  codeItemNameID: number;
  transacSeq: number;
  particulars: string;
  amount: number;
  subCode: number | null;
  codeItemName: string | null;
}

interface TimeSlotRow {
  ID: number;
  tblincomeID: number;
  date: string;
  time: string;
}

async function loadReceiptDetails(receiptId: number) {
  const headers = await queryRows<{
    ID: number;
    parCode: string;
    userID: number;
    date: string | null;
    receipt: number;
    donor: string | null;
    print: number | null;
  }>("SELECT ID, parCode, userID, date, receipt, donor, print FROM usedreceipt WHERE ID = ? LIMIT 1", [
    receiptId,
  ]);
  const header = headers[0];
  if (!header) return null;

  const lines = await queryRows<ReceiptLineRow>(
    `SELECT i.ID, i.usedreceiptID, i.code, i.codeItemNameID, i.transacSeq,
            COALESCE(i.particulars,'') AS particulars, COALESCE(i.amount,0) AS amount,
            ci.subCode, ci.codeItemName
     FROM tblincome i
     LEFT JOIN tblcodeitems ci ON ci.ID = i.codeItemNameID
     WHERE i.usedreceiptID = ?
     ORDER BY i.transacSeq ASC, i.ID ASC`,
    [receiptId]
  );

  const lineIds = lines.map((l) => l.ID);
  let times: TimeSlotRow[] = [];
  if (lineIds.length > 0) {
    const placeholders = lineIds.map(() => "?").join(",");
    times = await queryRows<TimeSlotRow>(
      `SELECT ID, tblincomeID, date, time FROM tbltime WHERE tblincomeID IN (${placeholders}) ORDER BY date ASC, time ASC`,
      lineIds
    );
  }

  const enriched = lines.map((l) => ({
    ...l,
    amount: Number(l.amount ?? 0),
    times: times
      .filter((t) => Number(t.tblincomeID) === Number(l.ID))
      .map((t) => ({ ...t, label: `${t.date} @ ${formatTime12Hour(t.time)}` })),
  }));
  const total = enriched.reduce((acc, l) => acc + l.amount, 0);

  return { header, lines: enriched, total };
}

export async function GET(req: NextRequest) {
  const auth = await requireOfficeUser();
  if ("error" in auth) return auth.error;
  const { user } = auth;

  try {
    const sp = req.nextUrl.searchParams;
    const donorQuery = sp.get("donorQuery");
    if (donorQuery !== null) {
      const q = `%${donorQuery.trim()}%`;
      const donors = await queryRows<{ donor: string }>(
        "SELECT DISTINCT donor FROM usedreceipt WHERE parCode = ? AND donor LIKE ? AND donor != '' ORDER BY donor ASC LIMIT 12",
        [user.parCode, q]
      );
      return NextResponse.json({ donors: donors.map((d) => d.donor) });
    }

    const receiptIdParam = sp.get("receiptId");
    if (receiptIdParam) {
      const detail = await loadReceiptDetails(Number(receiptIdParam));
      if (!detail) return NextResponse.json({ error: "Receipt not found." }, { status: 404 });
      return NextResponse.json({ receipt: detail });
    }

    const search = sp.get("search");
    if (search !== null) {
      const raw = search.trim();
      const monthParam = (sp.get("month") ?? "").trim();
      const codeParam = (sp.get("code") ?? "").trim();
      const rawPage = Number.parseInt(sp.get("page") ?? "1", 10);
      const rawPageSize = Number.parseInt(sp.get("pageSize") ?? "60", 10);
      const safePageSize = Number.isFinite(rawPageSize)
        ? Math.min(Math.max(rawPageSize, 1), 100)
        : 60;

      const conditions: string[] = ["u.parCode = ?", "u.receipt > 0"];
      const params: unknown[] = [user.parCode];

      if (/^\d{4}-\d{2}$/.test(monthParam)) {
        const [yy, mm] = monthParam.split("-");
        conditions.push("u.date LIKE ?");
        params.push(`${mm}-%-${yy}`);
      }
      if (codeParam) {
        conditions.push("i.code = ?");
        params.push(codeParam);
      }
      if (raw) {
        const like = `%${raw}%`;
        if (/^\d+$/.test(raw)) {
          conditions.push("(u.receipt = ? OR u.donor LIKE ?)");
          params.push(Number(raw), like);
        } else {
          conditions.push("(u.donor LIKE ? OR u.date LIKE ? OR i.particulars LIKE ?)");
          params.push(like, like, like);
        }
      }

      const whereSql = conditions.join(" AND ");
      const countRows = await queryRows<{ cnt: number }>(
        `SELECT COUNT(DISTINCT u.ID) AS cnt
         FROM usedreceipt u LEFT JOIN tblincome i ON i.usedreceiptID = u.ID
         WHERE ${whereSql}`,
        params
      );
      const totalCount = Number(countRows[0]?.cnt ?? 0);
      const totalPages = Math.max(1, Math.ceil(totalCount / safePageSize));
      const safePage = Number.isFinite(rawPage)
        ? Math.min(Math.max(rawPage, 1), totalPages)
        : 1;
      const offset = (safePage - 1) * safePageSize;

      const rows = await queryRows(
        `SELECT u.ID, u.date, u.receipt, u.donor, COALESCE(SUM(i.amount),0) AS total
         FROM usedreceipt u LEFT JOIN tblincome i ON i.usedreceiptID = u.ID
         WHERE ${whereSql}
         GROUP BY u.ID, u.date, u.receipt, u.donor
         ORDER BY u.receipt DESC LIMIT ${safePageSize} OFFSET ${offset}`,
        params
      );
      return NextResponse.json({
        results: rows,
        totalCount,
        page: safePage,
        pageSize: safePageSize,
        totalPages,
      });
    }

    const draftRows = await queryRows<{ ID: number }>(
      "SELECT ID FROM usedreceipt WHERE parCode = ? AND userID = ? AND receipt = 0 ORDER BY ID DESC LIMIT 1",
      [user.parCode, user.userID]
    );
    const draft = draftRows[0] ? await loadReceiptDetails(Number(draftRows[0].ID)) : null;

    const maxRows = await queryRows<{ maxR: number | null }>(
      "SELECT MAX(receipt) AS maxR FROM usedreceipt WHERE parCode = ?",
      [user.parCode]
    );
    const settingRows = await queryRows<{ arStart: number }>(
      "SELECT COALESCE(arStart,0) AS arStart FROM tblparishsettings WHERE parCode = ? LIMIT 1",
      [user.parCode]
    );
    const lastReceipt = Number(maxRows[0]?.maxR ?? 0);
    const nextReceipt = (lastReceipt > 0 ? lastReceipt : Number(settingRows[0]?.arStart ?? 0)) + 1;

    const monthIso = toManilaMonthYYYYMM();
    const [yy, mm] = monthIso.split("-");
    const monthReceipts = await queryRows<{
      ID: number;
      date: string;
      receipt: number;
      donor: string;
      total: number;
    }>(
      `SELECT u.ID, u.date, u.receipt, COALESCE(u.donor,'') AS donor, COALESCE(SUM(i.amount),0) AS total
       FROM usedreceipt u LEFT JOIN tblincome i ON i.usedreceiptID = u.ID
       WHERE u.parCode = ? AND u.receipt > 0 AND u.date LIKE ?
       GROUP BY u.ID, u.date, u.receipt, u.donor
       ORDER BY u.receipt DESC LIMIT 80`,
      [user.parCode, `${mm}-%-${yy}`]
    );

    const todayMmDd = toManilaDateMMDDYYYY();
    const remitCheck = await queryRows<{ ID: number }>(
      "SELECT ID FROM usedvoucher WHERE parCode = ? AND payee = 'Oeconomus' AND date = ? LIMIT 1",
      [user.parCode, `${mm}-28-${yy}`]
    );

    return NextResponse.json({
      draft,
      nextReceipt,
      todayMmDd,
      curiaLockedForMonth: Boolean(remitCheck[0]),
      monthReceipts,
      todayReceipts: monthReceipts.filter((r) => r.date === todayMmDd),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed loading receipts." },
      { status: getOfficeErrorStatus(err) }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireOfficeUser();
  if ("error" in auth) return auth.error;
  const { user } = auth;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const action = String(body.action ?? "");

    if (action === "addLine") {
      const code = String(body.code ?? "").trim();
      const codeItemNameID = Number(body.codeItemNameID ?? 0);
      const donor = String(body.donor ?? "").trim();
      const particulars = String(body.particulars ?? "").trim();
      const amount = parseMoneyInput(body.amount);

      if (!code || !codeItemNameID) {
        return NextResponse.json({ error: "Select an account category and sub-item." }, { status: 400 });
      }

      const draftRows = await queryRows<{ ID: number }>(
        "SELECT ID FROM usedreceipt WHERE parCode = ? AND userID = ? AND receipt = 0 ORDER BY ID DESC LIMIT 1",
        [user.parCode, user.userID]
      );
      let usedreceiptID = draftRows[0] ? Number(draftRows[0].ID) : 0;
      if (!usedreceiptID) {
        const ins = await execSql(
          "INSERT INTO usedreceipt (parCode, userID, receipt, donor) VALUES (?, ?, 0, ?)",
          [user.parCode, user.userID, donor]
        );
        usedreceiptID = ins.insertId;
      } else if (donor) {
        await execSql("UPDATE usedreceipt SET donor = ? WHERE ID = ?", [donor, usedreceiptID]);
      }

      const seqRows = await queryRows<{ maxSeq: number | null }>(
        "SELECT MAX(transacSeq) AS maxSeq FROM tblincome WHERE usedreceiptID = ?",
        [usedreceiptID]
      );
      const nextSeq = Number(seqRows[0]?.maxSeq ?? 0) + 1;

      const lineIns = await execSql(
        "INSERT INTO tblincome (usedreceiptID, code, codeItemNameID, transacSeq, particulars, amount) VALUES (?, ?, ?, ?, ?, ?)",
        [usedreceiptID, code, codeItemNameID, nextSeq, particulars, amount]
      );

      // Optional initial mass schedule slots
      const timeSlots = Array.isArray(body.timeSlots) ? body.timeSlots : [];
      for (const slot of timeSlots) {
        const s = slot as { date?: string; time?: string };
        if (s?.date && s?.time) {
          await execSql("INSERT INTO tbltime (tblincomeID, date, time) VALUES (?, ?, ?)", [
            lineIns.insertId,
            String(s.date).trim(),
            normalizeTimeTo24(String(s.time)),
          ]);
        }
      }

      const draft = await loadReceiptDetails(usedreceiptID);
      return NextResponse.json({ draft, lineId: lineIns.insertId });
    }

    if (action === "updateLine") {
      const id = Number(body.id ?? 0);
      if (!id) return NextResponse.json({ error: "Missing line ID." }, { status: 400 });
      if (body.particulars !== undefined) {
        await execSql("UPDATE tblincome SET particulars = ? WHERE ID = ?", [
          String(body.particulars),
          id,
        ]);
      }
      if (body.amount !== undefined) {
        await execSql("UPDATE tblincome SET amount = ? WHERE ID = ?", [
          parseMoneyInput(body.amount),
          id,
        ]);
      }
      const lineRows = await queryRows<{ usedreceiptID: number }>(
        "SELECT usedreceiptID FROM tblincome WHERE ID = ? LIMIT 1",
        [id]
      );
      const receipt = lineRows[0] ? await loadReceiptDetails(Number(lineRows[0].usedreceiptID)) : null;
      return NextResponse.json({ receipt });
    }

    if (action === "deleteLine") {
      const id = Number(body.id ?? 0);
      if (!id) return NextResponse.json({ error: "Missing line ID." }, { status: 400 });
      const lineRows = await queryRows<{ usedreceiptID: number }>(
        "SELECT usedreceiptID FROM tblincome WHERE ID = ? LIMIT 1",
        [id]
      );
      await execSql("DELETE FROM tbltime WHERE tblincomeID = ?", [id]);
      await execSql("DELETE FROM tblincome WHERE ID = ?", [id]);
      const receipt = lineRows[0] ? await loadReceiptDetails(Number(lineRows[0].usedreceiptID)) : null;
      return NextResponse.json({ receipt });
    }

    if (action === "addTime") {
      const tblincomeID = Number(body.tblincomeID ?? 0);
      const date = String(body.date ?? "").trim();
      const time = normalizeTimeTo24(String(body.time ?? ""));
      if (!tblincomeID || !date || !time) {
        return NextResponse.json({ error: "Line item, date, and time are required." }, { status: 400 });
      }
      const existing = await queryRows<{ ID: number }>(
        "SELECT ID FROM tbltime WHERE tblincomeID = ? AND date = ? AND time = ? LIMIT 1",
        [tblincomeID, date, time]
      );
      if (!existing[0]) {
        await execSql("INSERT INTO tbltime (tblincomeID, date, time) VALUES (?, ?, ?)", [
          tblincomeID,
          date,
          time,
        ]);
      }
      const lineRows = await queryRows<{ usedreceiptID: number }>(
        "SELECT usedreceiptID FROM tblincome WHERE ID = ? LIMIT 1",
        [tblincomeID]
      );
      const receipt = lineRows[0] ? await loadReceiptDetails(Number(lineRows[0].usedreceiptID)) : null;
      return NextResponse.json({ receipt });
    }

    if (action === "deleteTime") {
      const timeId = Number(body.timeId ?? 0);
      const rows = await queryRows<{ tblincomeID: number }>(
        "SELECT tblincomeID FROM tbltime WHERE ID = ? LIMIT 1",
        [timeId]
      );
      await execSql("DELETE FROM tbltime WHERE ID = ?", [timeId]);
      if (rows[0]) {
        const lineRows = await queryRows<{ usedreceiptID: number }>(
          "SELECT usedreceiptID FROM tblincome WHERE ID = ? LIMIT 1",
          [rows[0].tblincomeID]
        );
        const receipt = lineRows[0] ? await loadReceiptDetails(Number(lineRows[0].usedreceiptID)) : null;
        return NextResponse.json({ receipt });
      }
      return NextResponse.json({ ok: true });
    }

    if (action === "updateDonor") {
      const receiptId = Number(body.receiptId ?? 0);
      const donor = String(body.donor ?? "").trim();
      if (!receiptId) {
        // Create draft if user typed donor before adding first line
        const ins = await execSql(
          "INSERT INTO usedreceipt (parCode, userID, receipt, donor) VALUES (?, ?, 0, ?)",
          [user.parCode, user.userID, donor]
        );
        const draft = await loadReceiptDetails(ins.insertId);
        return NextResponse.json({ receipt: draft });
      }
      await execSql("UPDATE usedreceipt SET donor = ? WHERE ID = ? AND parCode = ?", [
        donor,
        receiptId,
        user.parCode,
      ]);
      const receipt = await loadReceiptDetails(receiptId);
      return NextResponse.json({ receipt });
    }

    if (action === "updateDate") {
      const receiptId = Number(body.receiptId ?? 0);
      const rawDate = String(body.date ?? "").trim();
      const mmddyyyy = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? isoToMmddyyyy(rawDate) : rawDate;
      if (!receiptId || !/^\d{2}-\d{2}-\d{4}$/.test(mmddyyyy)) {
        return NextResponse.json({ error: "Valid receipt ID and date are required." }, { status: 400 });
      }
      await execSql("UPDATE usedreceipt SET date = ? WHERE ID = ? AND parCode = ?", [
        mmddyyyy,
        receiptId,
        user.parCode,
      ]);
      const receipt = await loadReceiptDetails(receiptId);
      return NextResponse.json({ receipt });
    }

    if (action === "commitReceipt") {
      const printFlag = body.print ? 1 : 0;
      const rawDate = String(body.date ?? "").trim();
      const mmddyyyy = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
        ? isoToMmddyyyy(rawDate)
        : /^\d{2}-\d{2}-\d{4}$/.test(rawDate)
          ? rawDate
          : toManilaDateMMDDYYYY();
      const [mm, dd, yyyy] = mmddyyyy.split("-");
      const dateTransac = `${yyyy}-${mm}-${dd} 08:00:00`;

      const committed = await withTableLock(
        "usedreceipt WRITE, tblparishsettings READ, tbltransac WRITE, tblincome READ",
        async (conn) => {
          const [draftRows] = await conn.execute<RowDataPacket[]>(
            "SELECT ID FROM usedreceipt WHERE parCode = ? AND userID = ? AND receipt = 0 ORDER BY ID DESC LIMIT 1",
            [user.parCode, user.userID]
          );
          const draftId = Number(draftRows[0]?.ID ?? 0);
          if (!draftId) {
            throw new Error("No draft receipt found. Add at least one line item first.");
          }

          const [sumRows] = await conn.execute<RowDataPacket[]>(
            "SELECT COUNT(*) AS cnt, COALESCE(SUM(amount),0) AS total FROM tblincome WHERE usedreceiptID = ?",
            [draftId]
          );
          if (Number(sumRows[0]?.cnt ?? 0) === 0 || Number(sumRows[0]?.total ?? 0) <= 0) {
            throw new Error("Add at least one line item with an amount greater than 0 before posting.");
          }

          const [maxRows] = await conn.execute<RowDataPacket[]>(
            "SELECT MAX(receipt) AS maxR FROM usedreceipt WHERE parCode = ?",
            [user.parCode]
          );
          const lastR = Number(maxRows[0]?.maxR ?? 0);
          let nextR = lastR + 1;
          if (lastR === 0) {
            const [setRows] = await conn.execute<RowDataPacket[]>(
              "SELECT COALESCE(arStart,0) AS arStart FROM tblparishsettings WHERE parCode = ? LIMIT 1",
              [user.parCode]
            );
            nextR = Number(setRows[0]?.arStart ?? 0) + 1;
          }

          await conn.execute<ResultSetHeader>(
            "UPDATE usedreceipt SET date = ?, receipt = ?, print = ? WHERE ID = ?",
            [mmddyyyy, nextR, printFlag, draftId]
          );
          await conn.execute<ResultSetHeader>(
            "INSERT INTO tbltransac (parCode, date, tableref, tableID) VALUES (?, ?, 'AR', ?)",
            [user.parCode, dateTransac, draftId]
          );

          return { id: draftId, receiptNumber: nextR, date: mmddyyyy };
        }
      );

      const receipt = await loadReceiptDetails(committed.id);
      return NextResponse.json({ committed, receipt });
    }

    if (action === "cancelReceipt") {
      const receiptId = Number(body.receiptId ?? 0);
      if (!receiptId) return NextResponse.json({ error: "Missing receipt ID." }, { status: 400 });
      await execSql("UPDATE tblincome SET amount = 0, particulars = CONCAT('[CANCELLED] ', COALESCE(particulars,'')) WHERE usedreceiptID = ?", [
        receiptId,
      ]);
      const receipt = await loadReceiptDetails(receiptId);
      return NextResponse.json({ receipt });
    }

    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Receipt action failed." },
      { status: getOfficeErrorStatus(err) }
    );
  }
}
