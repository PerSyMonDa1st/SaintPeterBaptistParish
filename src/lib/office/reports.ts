import { execSql, queryRows } from "./db";
import { isoToMmddyyyy, previousMonthMmYyyy, toManilaDateMMDDYYYY } from "./utils";

export interface ParishHeader {
  parCode: string;
  parName: string;
  parAdd: string;
  pp: string;
  arStart: number;
  cvStart: number;
  genFund: number;
  conFund: number;
}

export async function getParishHeader(parCode: string): Promise<ParishHeader> {
  const rows = await queryRows<ParishHeader>(
    "SELECT parCode, parName, parAdd, COALESCE(pp,'') AS pp, COALESCE(arStart,0) AS arStart, COALESCE(cvStart,0) AS cvStart, COALESCE(genFund,0) AS genFund, COALESCE(conFund,0) AS conFund FROM tblparishsettings WHERE parCode = ? LIMIT 1",
    [parCode]
  );
  return (
    rows[0] ?? {
      parCode,
      parName: "San Pedro Bautista Parish",
      parAdd: "",
      pp: "",
      arStart: 0,
      cvStart: 0,
      genFund: 0,
      conFund: 0,
    }
  );
}

interface CodeRow {
  code: string;
  codeName: string;
}

interface CodeItemRow {
  ID: number;
  codeID: string;
  subCode: number;
  codeItemName: string;
}

async function getCodes(category: "inc" | "dis"): Promise<CodeRow[]> {
  return queryRows<CodeRow>(
    "SELECT code, codeName FROM tblcode WHERE category = ? ORDER BY chrono ASC",
    [category]
  );
}

async function getCodeItems(category: "inc" | "dis"): Promise<CodeItemRow[]> {
  return queryRows<CodeItemRow>(
    "SELECT ID, codeID, subCode, codeItemName FROM tblcodeitems WHERE category = ? ORDER BY codeID, subCode ASC",
    [category]
  );
}

export async function getDailyReport(
  parCode: string,
  userID: number,
  isoDate: string,
  scope: "inc" | "dis" | "both" | "conso" | "all"
) {
  const mmddyyyy = isoToMmddyyyy(isoDate);
  const parish = await getParishHeader(parCode);
  const filterByUser = userID > 0 && (scope === "inc" || scope === "dis" || scope === "both");
  const includeInc = scope !== "dis";
  const includeDis = scope !== "inc";

  const incCodes = await getCodes("inc");
  const disCodes = await getCodes("dis");

  const receipts: Array<{
    id: number;
    receipt: number;
    donor: string;
    totalsByCode: Record<string, number>;
    total: number;
  }> = [];
  const receiptTotalsByCode: Record<string, number> = {};
  let receiptGrandTotal = 0;

  if (includeInc) {
    const rParams: unknown[] = [parCode, mmddyyyy];
    let userClause = "";
    if (filterByUser) {
      userClause = " AND userID = ?";
      rParams.push(userID);
    }
    const headerRows = await queryRows<{ ID: number; receipt: number; donor: string }>(
      `SELECT ID, receipt, donor FROM usedreceipt WHERE parCode = ? AND date = ? AND receipt > 0${userClause} ORDER BY receipt ASC`,
      rParams
    );

    const lineRows = headerRows.length
      ? await queryRows<{ usedreceiptID: number; code: string; amt: number }>(
          `SELECT tblincome.usedreceiptID, tblincome.code, SUM(tblincome.amount) AS amt
           FROM tblincome INNER JOIN usedreceipt ON tblincome.usedreceiptID = usedreceipt.ID
           WHERE usedreceipt.parCode = ? AND usedreceipt.date = ? AND usedreceipt.receipt > 0${userClause}
           GROUP BY tblincome.usedreceiptID, tblincome.code`,
          rParams
        )
      : [];

    const map = new Map<number, Record<string, number>>();
    for (const l of lineRows) {
      const rec = map.get(Number(l.usedreceiptID)) ?? {};
      const val = Number(l.amt ?? 0);
      rec[l.code] = (rec[l.code] ?? 0) + val;
      map.set(Number(l.usedreceiptID), rec);
      receiptTotalsByCode[l.code] = (receiptTotalsByCode[l.code] ?? 0) + val;
      receiptGrandTotal += val;
    }
    for (const h of headerRows) {
      const totalsByCode = map.get(Number(h.ID)) ?? {};
      const total = Object.values(totalsByCode).reduce((a, b) => a + b, 0);
      receipts.push({
        id: Number(h.ID),
        receipt: Number(h.receipt),
        donor: h.donor ?? "",
        totalsByCode,
        total,
      });
    }
  }

  const disbursements: Array<{
    id: number;
    voucher: number;
    payee: string;
    totalsByCode: Record<string, number>;
    total: number;
  }> = [];
  const disburseTotalsByCode: Record<string, number> = {};
  let disburseGrandTotal = 0;

  if (includeDis) {
    const dParams: unknown[] = [parCode, mmddyyyy];
    let userClause = "";
    if (filterByUser) {
      userClause = " AND userID = ?";
      dParams.push(userID);
    }
    const headerRows = await queryRows<{ ID: number; voucher: number; payee: string }>(
      `SELECT ID, voucher, payee FROM usedvoucher WHERE parCode = ? AND date = ? AND voucher > 0${userClause} ORDER BY voucher ASC`,
      dParams
    );

    const lineRows = headerRows.length
      ? await queryRows<{ usedvoucherID: number; code: string; amt: number }>(
          `SELECT tbldisburse.usedvoucherID, tbldisburse.code, SUM(tbldisburse.amount) AS amt
           FROM tbldisburse INNER JOIN usedvoucher ON tbldisburse.usedvoucherID = usedvoucher.ID
           WHERE usedvoucher.parCode = ? AND usedvoucher.date = ? AND usedvoucher.voucher > 0${userClause}
           GROUP BY tbldisburse.usedvoucherID, tbldisburse.code`,
          dParams
        )
      : [];

    const map = new Map<number, Record<string, number>>();
    for (const l of lineRows) {
      const rec = map.get(Number(l.usedvoucherID)) ?? {};
      const val = Number(l.amt ?? 0);
      rec[l.code] = (rec[l.code] ?? 0) + val;
      map.set(Number(l.usedvoucherID), rec);
      disburseTotalsByCode[l.code] = (disburseTotalsByCode[l.code] ?? 0) + val;
      disburseGrandTotal += val;
    }
    for (const h of headerRows) {
      const totalsByCode = map.get(Number(h.ID)) ?? {};
      const total = Object.values(totalsByCode).reduce((a, b) => a + b, 0);
      disbursements.push({
        id: Number(h.ID),
        voucher: Number(h.voucher),
        payee: h.payee ?? "",
        totalsByCode,
        total,
      });
    }
  }

  const userRows = await queryRows<{ fullName: string; position: string }>(
    "SELECT fullName, position FROM admin WHERE ID = ? LIMIT 1",
    [userID]
  );

  return {
    type: "daily",
    parish,
    date: isoDate,
    mmddyyyy,
    scope,
    incCodes,
    disCodes,
    receipts,
    receiptTotalsByCode,
    receiptGrandTotal,
    disbursements,
    disburseTotalsByCode,
    disburseGrandTotal,
    netTotal: receiptGrandTotal - disburseGrandTotal,
    preparedBy: userRows[0] ?? { fullName: "", position: "" },
  };
}

export async function getMonthlyReport(parCode: string, yyyyMm: string) {
  const [year, month] = yyyyMm.split("-");
  const likePattern = `${month}-%-${year}`;
  const parish = await getParishHeader(parCode);

  const [incCodes, disCodes, incItems, disItems, incSums, disSums] = await Promise.all([
    getCodes("inc"),
    getCodes("dis"),
    getCodeItems("inc"),
    getCodeItems("dis"),
    queryRows<{ code: string; codeItemNameID: number; amt: number }>(
      `SELECT tblincome.code, tblincome.codeItemNameID, SUM(tblincome.amount) AS amt
       FROM tblincome INNER JOIN usedreceipt ON tblincome.usedreceiptID = usedreceipt.ID
       WHERE usedreceipt.parCode = ? AND usedreceipt.date LIKE ? AND usedreceipt.receipt > 0
       GROUP BY tblincome.code, tblincome.codeItemNameID`,
      [parCode, likePattern]
    ),
    queryRows<{ code: string; codeItemNameID: number; amt: number }>(
      `SELECT tbldisburse.code, tbldisburse.codeItemNameID, SUM(tbldisburse.amount) AS amt
       FROM tbldisburse INNER JOIN usedvoucher ON tbldisburse.usedvoucherID = usedvoucher.ID
       WHERE usedvoucher.parCode = ? AND usedvoucher.date LIKE ? AND usedvoucher.voucher > 0
       GROUP BY tbldisburse.code, tbldisburse.codeItemNameID`,
      [parCode, likePattern]
    ),
  ]);

  const buildGroups = (
    codes: CodeRow[],
    items: CodeItemRow[],
    sums: Array<{ code: string; codeItemNameID: number; amt: number }>
  ) => {
    const byKey = new Map<string, number>();
    const byCode = new Map<string, number>();
    let grandTotal = 0;
    for (const s of sums) {
      const val = Number(s.amt ?? 0);
      byKey.set(`${s.code}:${s.codeItemNameID}`, (byKey.get(`${s.code}:${s.codeItemNameID}`) ?? 0) + val);
      byCode.set(s.code, (byCode.get(s.code) ?? 0) + val);
      grandTotal += val;
    }
    const groups = codes.map((c) => ({
      code: c.code,
      codeName: c.codeName,
      total: byCode.get(c.code) ?? 0,
      items: items
        .filter((it) => it.codeID === c.code)
        .map((it) => ({
          id: Number(it.ID),
          subCode: Number(it.subCode),
          codeItemName: it.codeItemName,
          amount: byKey.get(`${c.code}:${it.ID}`) ?? 0,
        })),
    }));
    return { groups, grandTotal };
  };

  const income = buildGroups(incCodes, incItems, incSums);
  const disbursements = buildGroups(disCodes, disItems, disSums);

  return {
    type: "monthly",
    parish,
    month: yyyyMm,
    income,
    disbursements,
    netTotal: income.grandTotal - disbursements.grandTotal,
  };
}

export async function getGeneralLedger(parCode: string, isoDate: string, mode: "day" | "month") {
  const parish = await getParishHeader(parCode);
  const [year, month, day] = isoDate.split("-");
  const likePattern = mode === "month" ? `${month}-%-${year}` : `${month}-${day}-${year}`;

  const [receiptRows, voucherRows] = await Promise.all([
    queryRows<{
      id: number;
      date: string;
      refNo: number;
      party: string;
      total: number;
      particulars: string;
    }>(
      `SELECT u.ID AS id, u.date, u.receipt AS refNo, COALESCE(u.donor,'') AS party,
              COALESCE(SUM(i.amount),0) AS total,
              COALESCE(GROUP_CONCAT(DISTINCT i.particulars SEPARATOR '; '),'') AS particulars
       FROM usedreceipt u LEFT JOIN tblincome i ON i.usedreceiptID = u.ID
       WHERE u.parCode = ? AND u.date LIKE ? AND u.receipt > 0
       GROUP BY u.ID, u.date, u.receipt, u.donor
       ORDER BY u.date DESC, u.receipt DESC`,
      [parCode, likePattern]
    ),
    queryRows<{
      id: number;
      date: string;
      refNo: number;
      party: string;
      total: number;
      particulars: string;
    }>(
      `SELECT v.ID AS id, v.date, v.voucher AS refNo, COALESCE(v.payee,'') AS party,
              COALESCE(SUM(d.amount),0) AS total,
              COALESCE(GROUP_CONCAT(DISTINCT d.particulars SEPARATOR '; '),'') AS particulars
       FROM usedvoucher v LEFT JOIN tbldisburse d ON d.usedvoucherID = v.ID
       WHERE v.parCode = ? AND v.date LIKE ? AND v.voucher > 0
       GROUP BY v.ID, v.date, v.voucher, v.payee
       ORDER BY v.date DESC, v.voucher DESC`,
      [parCode, likePattern]
    ),
  ]);

  const entries = [
    ...receiptRows.map((r) => ({
      kind: "AR" as const,
      id: Number(r.id),
      date: r.date,
      ref: `${parCode}-${r.refNo}`,
      party: r.party,
      particulars: r.particulars,
      amount: Number(r.total ?? 0),
    })),
    ...voucherRows.map((v) => ({
      kind: "CV" as const,
      id: Number(v.id),
      date: v.date,
      ref: `${parCode}-${v.refNo}`,
      party: v.party,
      particulars: v.particulars,
      amount: Number(v.total ?? 0),
    })),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.ref.localeCompare(a.ref));

  const totalReceipts = receiptRows.reduce((acc, r) => acc + Number(r.total ?? 0), 0);
  const totalDisbursements = voucherRows.reduce((acc, v) => acc + Number(v.total ?? 0), 0);

  return {
    type: "history",
    parish,
    date: isoDate,
    mode,
    entries,
    totalReceipts,
    totalDisbursements,
    netTotal: totalReceipts - totalDisbursements,
  };
}

export async function getSubsidiaryLedger(
  parCode: string,
  yyyyMm: string,
  category?: "inc" | "dis",
  code?: string,
  codeItemId?: number
) {
  const parish = await getParishHeader(parCode);
  const [year, month] = yyyyMm.split("-");
  const likePattern = `${month}-%-${year}`;
  const [incCodes, disCodes, incItems, disItems] = await Promise.all([
    getCodes("inc"),
    getCodes("dis"),
    getCodeItems("inc"),
    getCodeItems("dis"),
  ]);

  const effectiveCat: "inc" | "dis" = category === "dis" ? "dis" : "inc";
  let rows: Array<{
    id: number;
    date: string;
    refNo: number;
    party: string;
    code: string;
    codeItemName: string;
    particulars: string;
    amount: number;
  }> = [];

  if (effectiveCat === "inc") {
    const params: unknown[] = [parCode, likePattern];
    let extra = "";
    if (codeItemId) {
      extra = " AND i.codeItemNameID = ?";
      params.push(codeItemId);
    } else if (code) {
      extra = " AND i.code = ?";
      params.push(code);
    }
    rows = await queryRows(
      `SELECT i.ID AS id, u.date, u.receipt AS refNo, COALESCE(u.donor,'') AS party,
              i.code, COALESCE(ci.codeItemName,'') AS codeItemName,
              COALESCE(i.particulars,'') AS particulars, COALESCE(i.amount,0) AS amount
       FROM tblincome i
       INNER JOIN usedreceipt u ON i.usedreceiptID = u.ID
       LEFT JOIN tblcodeitems ci ON ci.ID = i.codeItemNameID
       WHERE u.parCode = ? AND u.date LIKE ? AND u.receipt > 0${extra}
       ORDER BY u.date ASC, u.receipt ASC, i.transacSeq ASC`,
      params
    );
  } else {
    const params: unknown[] = [parCode, likePattern];
    let extra = "";
    if (codeItemId) {
      extra = " AND d.codeItemNameID = ?";
      params.push(codeItemId);
    } else if (code) {
      extra = " AND d.code = ?";
      params.push(code);
    }
    rows = await queryRows(
      `SELECT d.ID AS id, v.date, v.voucher AS refNo, COALESCE(v.payee,'') AS party,
              d.code, COALESCE(ci.codeItemName,'') AS codeItemName,
              COALESCE(d.particulars,'') AS particulars, COALESCE(d.amount,0) AS amount
       FROM tbldisburse d
       INNER JOIN usedvoucher v ON d.usedvoucherID = v.ID
       LEFT JOIN tblcodeitems ci ON ci.ID = d.codeItemNameID
       WHERE v.parCode = ? AND v.date LIKE ? AND v.voucher > 0${extra}
       ORDER BY v.date ASC, v.voucher ASC, d.transacSeq ASC`,
      params
    );
  }

  const total = rows.reduce((acc, r) => acc + Number(r.amount ?? 0), 0);

  return {
    type: "subsidiary",
    parish,
    month: yyyyMm,
    category: effectiveCat,
    code: code ?? "",
    codeItemId: codeItemId ?? null,
    incCodes,
    disCodes,
    incItems,
    disItems,
    rows,
    total,
  };
}

export async function getAnnualReport(parCode: string, year: string) {
  const parish = await getParishHeader(parCode);
  const likeYear = `%-${year}`;

  const [incCodes, disCodes, incRows, disRows] = await Promise.all([
    getCodes("inc"),
    getCodes("dis"),
    queryRows<{ code: string; mon: string; amt: number }>(
      `SELECT i.code, SUBSTRING(u.date,1,2) AS mon, SUM(i.amount) AS amt
       FROM tblincome i INNER JOIN usedreceipt u ON i.usedreceiptID = u.ID
       WHERE u.parCode = ? AND u.date LIKE ? AND u.receipt > 0
       GROUP BY i.code, SUBSTRING(u.date,1,2)`,
      [parCode, likeYear]
    ),
    queryRows<{ code: string; mon: string; amt: number }>(
      `SELECT d.code, SUBSTRING(v.date,1,2) AS mon, SUM(d.amount) AS amt
       FROM tbldisburse d INNER JOIN usedvoucher v ON d.usedvoucherID = v.ID
       WHERE v.parCode = ? AND v.date LIKE ? AND v.voucher > 0
       GROUP BY d.code, SUBSTRING(v.date,1,2)`,
      [parCode, likeYear]
    ),
  ]);

  const months = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];
  const pivot = (codes: CodeRow[], rows: Array<{ code: string; mon: string; amt: number }>) => {
    const monthlyTotals: Record<string, number> = {};
    for (const m of months) monthlyTotals[m] = 0;
    let grandTotal = 0;
    const data = codes.map((c) => {
      const byMonth: Record<string, number> = {};
      let rowTotal = 0;
      for (const m of months) {
        const hit = rows.find((r) => r.code === c.code && r.mon === m);
        const val = Number(hit?.amt ?? 0);
        byMonth[m] = val;
        rowTotal += val;
        monthlyTotals[m] += val;
        grandTotal += val;
      }
      return { code: c.code, codeName: c.codeName, byMonth, total: rowTotal };
    });
    return { rows: data, monthlyTotals, grandTotal };
  };

  const income = pivot(incCodes, incRows);
  const disbursements = pivot(disCodes, disRows);

  return {
    type: "annual",
    parish,
    year,
    months,
    income,
    disbursements,
    netTotal: income.grandTotal - disbursements.grandTotal,
  };
}

export async function getRemittanceReport(parCode: string, yyyyMm: string) {
  const parish = await getParishHeader(parCode);
  const [year, month] = yyyyMm.split("-");
  const likePattern = `${month}-%-${year}`;
  const monRemit = `${month}-${year}`;

  const [codeSums, curiaRows, existingVoucher] = await Promise.all([
    queryRows<{ code: string; amt: number }>(
      `SELECT i.code, SUM(i.amount) AS amt
       FROM tblincome i INNER JOIN usedreceipt u ON i.usedreceiptID = u.ID
       WHERE u.parCode = ? AND u.date LIKE ? AND u.receipt > 0 AND i.code IN ('I','IV','V')
       GROUP BY i.code`,
      [parCode, likePattern]
    ),
    queryRows<{ category: string; details: string; amount: number }>(
      "SELECT category, details, amount FROM tblcuria WHERE parCode = ? AND date = ?",
      [parCode, monRemit]
    ),
    queryRows<{ ID: number; voucher: number }>(
      "SELECT ID, voucher FROM usedvoucher WHERE parCode = ? AND payee = 'Oeconomus' AND date LIKE ? LIMIT 1",
      [parCode, likePattern]
    ),
  ]);

  const sumFor = (c: string) => Number(codeSums.find((r) => r.code === c)?.amt ?? 0);
  const codeITotal = sumFor("I");
  const codeIShare = Math.round(codeITotal * 0.15 * 100) / 100;
  const codeIVTotal = sumFor("IV");
  const codeVTotal = sumFor("V");

  const getCat = (cat: string) => {
    const r = curiaRows.find((x) => x.category === cat);
    return { details: r?.details ?? "", amount: Number(r?.amount ?? 0) };
  };

  const bination = getCat("bination");
  const confirmations = getCat("confirmations");
  const sepultura = getCat("sepultura");
  const others1 = getCat("others1");
  const others2 = getCat("others2");
  const others3 = getCat("others3");

  const grandTotal =
    codeIShare +
    codeIVTotal +
    codeVTotal +
    bination.amount +
    confirmations.amount +
    sepultura.amount +
    others1.amount +
    others2.amount +
    others3.amount;

  const today = toManilaDateMMDDYYYY();
  const [tm, td, ty] = today.split("-").map(Number);
  const todayVal = ty * 10000 + tm * 100 + td;
  const allowVal = Number(year) * 10000 + Number(month) * 100 + 28;

  return {
    type: "remittance",
    parish,
    month: yyyyMm,
    monRemit,
    voucherIssued: existingVoucher[0] ? Number(existingVoucher[0].voucher) : null,
    canIssueVoucher: todayVal >= allowVal && !existingVoucher[0],
    postDate: `${month}-28-${year}`,
    codeITotal,
    codeIShare,
    codeIVTotal,
    codeVTotal,
    manual: { bination, confirmations, sepultura, others1, others2, others3 },
    grandTotal,
  };
}

export async function saveRemittanceValue(
  parCode: string,
  monRemit: string,
  category: string,
  field: "details" | "amount",
  value: string | number
) {
  const allowedCats = new Set(["bination", "confirmations", "sepultura", "others1", "others2", "others3"]);
  if (!allowedCats.has(category)) {
    throw new Error("Invalid remittance category.");
  }
  const existing = await queryRows<{ ID: number }>(
    "SELECT ID FROM tblcuria WHERE parCode = ? AND date = ? AND category = ? LIMIT 1",
    [parCode, monRemit, category]
  );
  if (existing[0]) {
    if (field === "details") {
      await execSql("UPDATE tblcuria SET details = ? WHERE ID = ?", [String(value), existing[0].ID]);
    } else {
      await execSql("UPDATE tblcuria SET amount = ? WHERE ID = ?", [Number(value) || 0, existing[0].ID]);
    }
  } else {
    const details = field === "details" ? String(value) : "";
    const amount = field === "amount" ? Number(value) || 0 : 0;
    await execSql(
      "INSERT INTO tblcuria (parCode, date, category, details, amount) VALUES (?, ?, ?, ?, ?)",
      [parCode, monRemit, category, details, amount]
    );
  }
}

export async function getCuriaReport(parCode: string, yyyyMm: string) {
  const parish = await getParishHeader(parCode);
  const [year, month] = yyyyMm.split("-");
  const likePattern = `${month}-%-${year}`;
  const monPast = previousMonthMmYyyy(yyyyMm);

  const trialRows = await queryRows<{ beginGenFund: number; beginConsFund: number }>(
    "SELECT beginGenFund, beginConsFund FROM tbltrialbalance WHERE parCode = ? AND monYear = ? LIMIT 1",
    [parCode, monPast]
  );
  const beginGenFund = trialRows[0] ? Number(trialRows[0].beginGenFund ?? 0) : Number(parish.genFund ?? 0);
  const beginConsFund = trialRows[0] ? Number(trialRows[0].beginConsFund ?? 0) : Number(parish.conFund ?? 0);

  const [incCodesAll, disCodesAll] = await Promise.all([getCodes("inc"), getCodes("dis")]);

  // Exact reportClass.php General Fund exclusions (code != 'VIII', excluding development fund items)
  const genIncSums = await queryRows<{ code: string; amt: number }>(
    `SELECT i.code, SUM(i.amount) AS amt
     FROM tblincome i
     INNER JOIN usedreceipt u ON i.usedreceiptID = u.ID
     INNER JOIN tblcodeitems ci ON i.codeItemNameID = ci.ID
     WHERE u.parCode = ? AND u.date LIKE ? AND u.receipt > 0
       AND i.code != 'VIII'
       AND ci.codeItemName != 'for Development Fund'
       AND ci.ID != 100
     GROUP BY i.code`,
    [parCode, likePattern]
  );
  const genDisSums = await queryRows<{ code: string; amt: number }>(
    `SELECT d.code, SUM(d.amount) AS amt
     FROM tbldisburse d
     INNER JOIN usedvoucher v ON d.usedvoucherID = v.ID
     INNER JOIN tblcodeitems ci ON d.codeItemNameID = ci.ID
     WHERE v.parCode = ? AND v.date LIKE ? AND v.voucher > 0
       AND d.code != 'VIII'
       AND ci.ID != 88 AND ci.ID != 102
     GROUP BY d.code`,
    [parCode, likePattern]
  );

  const generalReceipts = incCodesAll
    .filter((c) => c.code !== "VIII")
    .map((c) => ({
      code: c.code,
      codeName: c.codeName,
      amount: Number(genIncSums.find((s) => s.code === c.code)?.amt ?? 0),
    }));
  const generalDisbursements = disCodesAll
    .filter((c) => c.code !== "VIII")
    .map((c) => ({
      code: c.code,
      codeName: c.codeName,
      amount: Number(genDisSums.find((s) => s.code === c.code)?.amt ?? 0),
    }));

  const generalTotalReceipts = generalReceipts.reduce((a, b) => a + b.amount, 0);
  const generalTotalDisbursements = generalDisbursements.reduce((a, b) => a + b.amount, 0);
  const generalEndingBalance = beginGenFund + generalTotalReceipts - generalTotalDisbursements;

  // Exact reportClass.php Development Fund formulas
  const scalar = async (sql: string, params: unknown[]) => {
    const r = await queryRows<{ amt: number }>(sql, params);
    return Number(r[0]?.amt ?? 0);
  };

  const [devVi, devViii, devX, devDisViii, devDisX] = await Promise.all([
    scalar(
      `SELECT COALESCE(SUM(i.amount),0) AS amt FROM tblincome i
       INNER JOIN usedreceipt u ON i.usedreceiptID = u.ID
       INNER JOIN tblcodeitems ci ON i.codeItemNameID = ci.ID
       WHERE u.parCode = ? AND u.date LIKE ? AND u.receipt > 0 AND i.code = 'VI' AND ci.subCode = 2`,
      [parCode, likePattern]
    ),
    scalar(
      `SELECT COALESCE(SUM(i.amount),0) AS amt FROM tblincome i
       INNER JOIN usedreceipt u ON i.usedreceiptID = u.ID
       WHERE u.parCode = ? AND u.date LIKE ? AND u.receipt > 0 AND i.code = 'VIII'`,
      [parCode, likePattern]
    ),
    scalar(
      `SELECT COALESCE(SUM(i.amount),0) AS amt FROM tblincome i
       INNER JOIN usedreceipt u ON i.usedreceiptID = u.ID
       INNER JOIN tblcodeitems ci ON i.codeItemNameID = ci.ID
       WHERE u.parCode = ? AND u.date LIKE ? AND u.receipt > 0 AND i.code = 'X' AND ci.subCode = 2`,
      [parCode, likePattern]
    ),
    scalar(
      `SELECT COALESCE(SUM(d.amount),0) AS amt FROM tbldisburse d
       INNER JOIN usedvoucher v ON d.usedvoucherID = v.ID
       WHERE v.parCode = ? AND v.date LIKE ? AND v.voucher > 0 AND d.code = 'VIII'`,
      [parCode, likePattern]
    ),
    scalar(
      `SELECT COALESCE(SUM(d.amount),0) AS amt FROM tbldisburse d
       INNER JOIN usedvoucher v ON d.usedvoucherID = v.ID
       INNER JOIN tblcodeitems ci ON d.codeItemNameID = ci.ID
       WHERE v.parCode = ? AND v.date LIKE ? AND v.voucher > 0 AND d.code = 'X' AND ci.subCode = 2 AND ci.ID != 101`,
      [parCode, likePattern]
    ),
  ]);

  const devTotalReceipts = devVi + devViii + devX;
  const devTotalDisbursements = devDisViii + devDisX;
  const devEndingBalance = beginConsFund + devTotalReceipts - devTotalDisbursements;

  return {
    type: "curia",
    parish,
    month: yyyyMm,
    monPast,
    generalFund: {
      beginningBalance: beginGenFund,
      receipts: generalReceipts,
      totalReceipts: generalTotalReceipts,
      disbursements: generalDisbursements,
      totalDisbursements: generalTotalDisbursements,
      endingBalance: generalEndingBalance,
    },
    developmentFund: {
      beginningBalance: beginConsFund,
      receipts: [
        { code: "VI", codeName: "Donations (for Development Fund)", amount: devVi },
        { code: "VIII", codeName: "Fund Drive / Construction Projects", amount: devViii },
        { code: "X", codeName: "Loans (Development Fund)", amount: devX },
      ],
      totalReceipts: devTotalReceipts,
      disbursements: [
        { code: "VIII", codeName: "Construction Projects", amount: devDisViii },
        { code: "X", codeName: "Loans Payment (Development Fund)", amount: devDisX },
      ],
      totalDisbursements: devTotalDisbursements,
      endingBalance: devEndingBalance,
    },
  };
}
