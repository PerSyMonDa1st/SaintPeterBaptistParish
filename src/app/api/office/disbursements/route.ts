import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { NextRequest, NextResponse } from "next/server";
import { execSql, getOfficeErrorStatus, queryRows, withTableLock } from "@/lib/office/db";
import { requireOfficeUser } from "@/lib/office/session";
import {
  getManilaNowParts,
  isDayWithinLastMonthWindow,
  parseMoneyInput,
  toManilaDateMMDDYYYY,
  toManilaMonthYYYYMM,
} from "@/lib/office/utils";

async function loadVoucherDetails(voucherId: number) {
  const headers = await queryRows<{
    ID: number;
    date: string | null;
    parCode: string;
    userID: number;
    voucher: number;
    payee: string | null;
    approved: string | null;
    print: number | null;
  }>("SELECT ID, date, parCode, userID, voucher, payee, approved, print FROM usedvoucher WHERE ID = ? LIMIT 1", [
    voucherId,
  ]);
  const header = headers[0];
  if (!header) return null;

  const lines = await queryRows<{
    ID: number;
    usedvoucherID: number;
    transacSeq: number;
    code: string;
    codeItemNameID: number;
    particulars: string;
    amount: number;
    subCode: number | null;
    codeItemName: string | null;
  }>(
    `SELECT d.ID, d.usedvoucherID, d.transacSeq, d.code, d.codeItemNameID,
            COALESCE(d.particulars,'') AS particulars, COALESCE(d.amount,0) AS amount,
            ci.subCode, ci.codeItemName
     FROM tbldisburse d
     LEFT JOIN tblcodeitems ci ON ci.ID = d.codeItemNameID
     WHERE d.usedvoucherID = ?
     ORDER BY d.transacSeq ASC, d.ID ASC`,
    [voucherId]
  );

  const total = lines.reduce((acc, l) => acc + Number(l.amount ?? 0), 0);
  return {
    header,
    lines: lines.map((l) => ({ ...l, amount: Number(l.amount ?? 0) })),
    total,
  };
}

function getLastMonth28thMmDd(): string {
  const p = getManilaNowParts();
  let y = Number(p.year);
  let m = Number(p.month) - 1;
  if (m === 0) {
    m = 12;
    y -= 1;
  }
  return `${String(m).padStart(2, "0")}-28-${y}`;
}

export async function GET(req: NextRequest) {
  const auth = await requireOfficeUser();
  if ("error" in auth) return auth.error;
  const { user } = auth;

  try {
    const voucherIdParam = req.nextUrl.searchParams.get("voucherId");
    if (voucherIdParam) {
      const detail = await loadVoucherDetails(Number(voucherIdParam));
      if (!detail) return NextResponse.json({ error: "Voucher not found." }, { status: 404 });
      return NextResponse.json({ voucher: detail });
    }

    const draftRows = await queryRows<{ ID: number }>(
      "SELECT ID FROM usedvoucher WHERE parCode = ? AND userID = ? AND voucher = 0 ORDER BY ID DESC LIMIT 1",
      [user.parCode, user.userID]
    );
    const draft = draftRows[0] ? await loadVoucherDetails(Number(draftRows[0].ID)) : null;

    const maxRows = await queryRows<{ maxV: number | null }>(
      "SELECT MAX(voucher) AS maxV FROM usedvoucher WHERE parCode = ?",
      [user.parCode]
    );
    const settingRows = await queryRows<{ cvStart: number; pp: string }>(
      "SELECT COALESCE(cvStart,0) AS cvStart, COALESCE(pp,'') AS pp FROM tblparishsettings WHERE parCode = ? LIMIT 1",
      [user.parCode]
    );
    const lastV = Number(maxRows[0]?.maxV ?? 0);
    const nextVoucher = (lastV > 0 ? lastV : Number(settingRows[0]?.cvStart ?? 0)) + 1;

    const monthIso = toManilaMonthYYYYMM();
    const [yy, mm] = monthIso.split("-");
    const monthVouchers = await queryRows(
      `SELECT v.ID, v.date, v.voucher, COALESCE(v.payee,'') AS payee, COALESCE(SUM(d.amount),0) AS total
       FROM usedvoucher v LEFT JOIN tbldisburse d ON d.usedvoucherID = v.ID
       WHERE v.parCode = ? AND v.voucher > 0 AND v.date LIKE ?
       GROUP BY v.ID, v.date, v.voucher, v.payee
       ORDER BY v.voucher DESC LIMIT 80`,
      [user.parCode, `${mm}-%-${yy}`]
    );

    return NextResponse.json({
      draft,
      nextVoucher,
      parishPriest: settingRows[0]?.pp ?? "",
      allowLastMonth: isDayWithinLastMonthWindow(),
      lastMonth28th: getLastMonth28thMmDd(),
      monthVouchers,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed loading disbursements." },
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
      const payee = String(body.payee ?? "").trim();
      const amount = parseMoneyInput(body.amount);

      if (code === "IX") {
        return NextResponse.json(
          { error: "Go to Reports -> Encode Remittance to issue a Curia Remittance voucher." },
          { status: 400 }
        );
      }
      if (!code || !codeItemNameID) {
        return NextResponse.json({ error: "Select an account category and sub-item." }, { status: 400 });
      }

      const codeNameRows = await queryRows<{ codeName: string }>(
        "SELECT codeName FROM tblcode WHERE category = 'dis' AND code = ? LIMIT 1",
        [code]
      );
      const itemRows = await queryRows<{ codeItemName: string }>(
        "SELECT codeItemName FROM tblcodeitems WHERE ID = ? LIMIT 1",
        [codeItemNameID]
      );
      const defaultParticulars = `${codeNameRows[0]?.codeName ?? code}: ${itemRows[0]?.codeItemName ?? ""}`;
      const particulars = String(body.particulars ?? "").trim() || defaultParticulars;

      const draftRows = await queryRows<{ ID: number }>(
        "SELECT ID FROM usedvoucher WHERE parCode = ? AND userID = ? AND voucher = 0 ORDER BY ID DESC LIMIT 1",
        [user.parCode, user.userID]
      );
      let usedvoucherID = draftRows[0] ? Number(draftRows[0].ID) : 0;
      if (!usedvoucherID) {
        const ins = await execSql(
          "INSERT INTO usedvoucher (parCode, userID, voucher, payee) VALUES (?, ?, 0, ?)",
          [user.parCode, user.userID, payee]
        );
        usedvoucherID = ins.insertId;
      } else if (payee) {
        await execSql("UPDATE usedvoucher SET payee = ? WHERE ID = ?", [payee, usedvoucherID]);
      }

      const seqRows = await queryRows<{ maxSeq: number | null }>(
        "SELECT MAX(transacSeq) AS maxSeq FROM tbldisburse WHERE usedvoucherID = ?",
        [usedvoucherID]
      );
      const nextSeq = Number(seqRows[0]?.maxSeq ?? 0) + 1;

      await execSql(
        "INSERT INTO tbldisburse (usedvoucherID, transacSeq, code, codeItemNameID, particulars, amount) VALUES (?, ?, ?, ?, ?, ?)",
        [usedvoucherID, nextSeq, code, codeItemNameID, particulars, amount]
      );

      const draft = await loadVoucherDetails(usedvoucherID);
      return NextResponse.json({ draft });
    }

    if (action === "updateLine") {
      const id = Number(body.id ?? 0);
      if (!id) return NextResponse.json({ error: "Missing line ID." }, { status: 400 });
      if (body.particulars !== undefined) {
        await execSql("UPDATE tbldisburse SET particulars = ? WHERE ID = ?", [
          String(body.particulars),
          id,
        ]);
      }
      if (body.amount !== undefined) {
        await execSql("UPDATE tbldisburse SET amount = ? WHERE ID = ?", [
          parseMoneyInput(body.amount),
          id,
        ]);
      }
      const lineRows = await queryRows<{ usedvoucherID: number }>(
        "SELECT usedvoucherID FROM tbldisburse WHERE ID = ? LIMIT 1",
        [id]
      );
      const voucher = lineRows[0] ? await loadVoucherDetails(Number(lineRows[0].usedvoucherID)) : null;
      return NextResponse.json({ voucher });
    }

    if (action === "deleteLine") {
      const id = Number(body.id ?? 0);
      if (!id) return NextResponse.json({ error: "Missing line ID." }, { status: 400 });
      const lineRows = await queryRows<{ usedvoucherID: number }>(
        "SELECT usedvoucherID FROM tbldisburse WHERE ID = ? LIMIT 1",
        [id]
      );
      await execSql("DELETE FROM tbldisburse WHERE ID = ?", [id]);
      const voucher = lineRows[0] ? await loadVoucherDetails(Number(lineRows[0].usedvoucherID)) : null;
      return NextResponse.json({ voucher });
    }

    if (action === "updatePayee") {
      const voucherId = Number(body.voucherId ?? 0);
      const payee = String(body.payee ?? "").trim();
      if (!voucherId) {
        const ins = await execSql(
          "INSERT INTO usedvoucher (parCode, userID, voucher, payee) VALUES (?, ?, 0, ?)",
          [user.parCode, user.userID, payee]
        );
        const draft = await loadVoucherDetails(ins.insertId);
        return NextResponse.json({ voucher: draft });
      }
      await execSql("UPDATE usedvoucher SET payee = ? WHERE ID = ? AND parCode = ?", [
        payee,
        voucherId,
        user.parCode,
      ]);
      const voucher = await loadVoucherDetails(voucherId);
      return NextResponse.json({ voucher });
    }

    if (action === "postVoucher") {
      const printFlag = body.print ? 1 : 0;
      const recordLastMonth = Boolean(body.recordLastMonth) && isDayWithinLastMonthWindow();
      const dateStr = recordLastMonth ? getLastMonth28thMmDd() : toManilaDateMMDDYYYY();
      const [mm, dd, yyyy] = dateStr.split("-");
      const dateTransac = `${yyyy}-${mm}-${dd} 08:00:00`;

      const committed = await withTableLock(
        "usedvoucher WRITE, tblparishsettings READ, tbltransac WRITE, tbldisburse READ",
        async (conn) => {
          const [draftRows] = await conn.execute<RowDataPacket[]>(
            "SELECT ID FROM usedvoucher WHERE parCode = ? AND userID = ? AND voucher = 0 ORDER BY ID DESC LIMIT 1",
            [user.parCode, user.userID]
          );
          const draftId = Number(draftRows[0]?.ID ?? 0);
          if (!draftId) throw new Error("No draft voucher found.");

          const [sumRows] = await conn.execute<RowDataPacket[]>(
            "SELECT COUNT(*) AS cnt, COALESCE(SUM(amount),0) AS total FROM tbldisburse WHERE usedvoucherID = ?",
            [draftId]
          );
          if (Number(sumRows[0]?.cnt ?? 0) === 0 || Number(sumRows[0]?.total ?? 0) <= 0) {
            throw new Error("Add at least one line item with an amount greater than 0.");
          }

          const [setRows] = await conn.execute<RowDataPacket[]>(
            "SELECT COALESCE(cvStart,0) AS cvStart, COALESCE(pp,'') AS pp FROM tblparishsettings WHERE parCode = ? LIMIT 1",
            [user.parCode]
          );
          const [maxRows] = await conn.execute<RowDataPacket[]>(
            "SELECT MAX(voucher) AS maxV FROM usedvoucher WHERE parCode = ?",
            [user.parCode]
          );
          const lastV = Number(maxRows[0]?.maxV ?? 0);
          const nextV = (lastV > 0 ? lastV : Number(setRows[0]?.cvStart ?? 0)) + 1;
          const approved = String(setRows[0]?.pp ?? "");

          await conn.execute<ResultSetHeader>(
            "UPDATE usedvoucher SET date = ?, voucher = ?, approved = ?, print = ? WHERE ID = ?",
            [dateStr, nextV, approved, printFlag, draftId]
          );
          await conn.execute<ResultSetHeader>(
            "INSERT INTO tbltransac (parCode, date, tableref, tableID) VALUES (?, ?, 'CV', ?)",
            [user.parCode, dateTransac, draftId]
          );
          return { id: draftId, voucherNumber: nextV, date: dateStr };
        }
      );

      const voucher = await loadVoucherDetails(committed.id);
      return NextResponse.json({ committed, voucher });
    }

    if (action === "postRemit") {
      const dateStr = String(body.date ?? "").trim(); // MM-28-YYYY
      const amount = parseMoneyInput(body.amount);
      const printFlag = body.print ? 1 : 0;
      const payee = String(body.payee ?? "Oeconomus").trim() || "Oeconomus";
      if (!/^\d{2}-\d{2}-\d{4}$/.test(dateStr) || amount <= 0) {
        return NextResponse.json({ error: "Valid remittance date and amount are required." }, { status: 400 });
      }
      const [mm, dd, yyyy] = dateStr.split("-");
      const viewMon = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, 1)).toLocaleDateString("en-US", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });
      const dateTransac = `${yyyy}-${mm}-${dd} 08:00:00`;

      const committed = await withTableLock(
        "usedvoucher WRITE, tbldisburse WRITE, tblparishsettings READ, tbltransac WRITE",
        async (conn) => {
          const [dup] = await conn.execute<RowDataPacket[]>(
            "SELECT ID, voucher FROM usedvoucher WHERE parCode = ? AND payee = 'Oeconomus' AND date LIKE ? LIMIT 1",
            [user.parCode, `${mm}-%-${yyyy}`]
          );
          if (dup[0]) {
            throw new Error(`Remittance voucher CV #${dup[0].voucher} was already issued for ${viewMon}.`);
          }
          const [setRows] = await conn.execute<RowDataPacket[]>(
            "SELECT COALESCE(cvStart,0) AS cvStart, COALESCE(pp,'') AS pp FROM tblparishsettings WHERE parCode = ? LIMIT 1",
            [user.parCode]
          );
          const [maxRows] = await conn.execute<RowDataPacket[]>(
            "SELECT MAX(voucher) AS maxV FROM usedvoucher WHERE parCode = ?",
            [user.parCode]
          );
          const lastV = Number(maxRows[0]?.maxV ?? 0);
          const nextV = (lastV > 0 ? lastV : Number(setRows[0]?.cvStart ?? 0)) + 1;
          const approved = String(setRows[0]?.pp ?? "");

          const [ins] = await conn.execute<ResultSetHeader>(
            "INSERT INTO usedvoucher (date, parCode, userID, voucher, payee, approved, print) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [dateStr, user.parCode, user.userID, nextV, payee, approved, printFlag]
          );
          const voucherId = ins.insertId;
          await conn.execute<ResultSetHeader>(
            "INSERT INTO tbldisburse (usedvoucherID, transacSeq, code, codeItemNameID, particulars, amount) VALUES (?, 1, 'IX', 95, ?, ?)",
            [voucherId, `Representing payment for Curia Remittance for the Month of ${viewMon}`, amount]
          );
          await conn.execute<ResultSetHeader>(
            "INSERT INTO tbltransac (parCode, date, tableref, tableID) VALUES (?, ?, 'CV', ?)",
            [user.parCode, dateTransac, voucherId]
          );
          return { id: voucherId, voucherNumber: nextV, date: dateStr };
        }
      );

      const voucher = await loadVoucherDetails(committed.id);
      return NextResponse.json({ committed, voucher });
    }

    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Disbursement action failed." },
      { status: getOfficeErrorStatus(err) }
    );
  }
}
