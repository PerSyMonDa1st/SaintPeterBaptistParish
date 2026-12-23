import { NextRequest, NextResponse } from "next/server";
import { execSql, getOfficeErrorStatus, queryRows } from "@/lib/office/db";
import { requireOfficeUser } from "@/lib/office/session";
import { toManilaMonthYYYYMM } from "@/lib/office/utils";

const BOOK_CONFIG = {
  baptism: {
    table: "baptism",
    searchCols: ["fullName", "father", "mother", "remarks"],
    orderCol: "fullName",
    columns: [
      "parishname",
      "parishadd",
      "fullName",
      "father",
      "mother",
      "bornin",
      "birthdate",
      "bapdate",
      "sponsor_1",
      "sponsor_2",
      "minister",
      "reg_no",
      "reg_page",
      "reg_line",
      "remarks",
    ],
    canDelete: false,
  },
  confirmation: {
    table: "confirmation",
    searchCols: ["fullName", "father", "mother", "remarks"],
    orderCol: "fullName",
    columns: [
      "parishname",
      "parishadd",
      "confirmDate",
      "fullName",
      "father",
      "mother",
      "sponsor_1",
      "sponsor_2",
      "minister",
      "reg_no",
      "reg_page",
      "reg_line",
      "remarks",
    ],
    canDelete: false,
  },
  marriage: {
    table: "marriage",
    searchCols: ["groom", "bride", "groomFather", "brideFather", "remarks"],
    orderCol: "marriageDate",
    columns: [
      "parishname",
      "parishadd",
      "marriageDate",
      "groom",
      "groomAge",
      "groomFather",
      "groomMother",
      "bride",
      "brideAge",
      "brideFather",
      "brideMother",
      "sponsor_1",
      "sponsor_2",
      "minister",
      "reg_no",
      "reg_page",
      "reg_line",
      "remarks",
    ],
    canDelete: false,
  },
  death: {
    table: "death",
    searchCols: ["fullName", "father", "mother", "cemetery", "remarks"],
    orderCol: "fullName",
    columns: [
      "parishname",
      "parishadd",
      "fullName",
      "residence",
      "status",
      "age",
      "father",
      "mother",
      "marriedto",
      "deathDate",
      "burialDate",
      "cemetery",
      "cause",
      "sacrament",
      "reg_no",
      "reg_page",
      "remarks",
    ],
    canDelete: true,
  },
} as const;

type SacramentalBookKey = keyof typeof BOOK_CONFIG;

function isSacramentalBook(val: string): val is SacramentalBookKey {
  return val in BOOK_CONFIG;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ book: string }> }
) {
  const auth = await requireOfficeUser();
  if ("error" in auth) return auth.error;
  const { user } = auth;
  const { book } = await context.params;

  try {
    if (book === "bonorum") {
      const mode = req.nextUrl.searchParams.get("mode") || "update";
      if (mode === "listAll") {
        const mon = req.nextUrl.searchParams.get("mon") || toManilaMonthYYYYMM();
        const [y, m] = mon.split("-");
        const likePattern = `${m}-%-${y}`;
        const items = await queryRows(
          `SELECT d.ID AS tbldisburseID, v.date, v.payee, d.particulars, d.amount,
                  b.location, b.quantity, b.description, b.donation, b.remarks
           FROM tbldisburse d
           INNER JOIN usedvoucher v ON v.ID = d.usedvoucherID
           INNER JOIN tblbonorum b ON d.ID = b.tbldisburseID
           WHERE v.date LIKE ? AND d.code = 'IV'
           ORDER BY v.date DESC`,
          [likePattern]
        );
        return NextResponse.json({ mode, mon, items });
      }
      const items = await queryRows(
        `SELECT d.ID AS tbldisburseID, v.date, v.payee, d.particulars, d.amount,
                COALESCE(b.location,'') AS location, COALESCE(b.quantity,1) AS quantity,
                COALESCE(b.description,'') AS description, COALESCE(b.donation,'') AS donation,
                COALESCE(b.remarks,'') AS remarks
         FROM tbldisburse d
         INNER JOIN usedvoucher v ON v.ID = d.usedvoucherID
         LEFT JOIN tblbonorum b ON d.ID = b.tbldisburseID
         WHERE d.code = 'IV'
         ORDER BY v.date DESC, d.ID DESC`
      );
      return NextResponse.json({ mode, items });
    }

    if (!isSacramentalBook(book)) {
      return NextResponse.json({ error: "Unknown book." }, { status: 404 });
    }

    const cfg = BOOK_CONFIG[book];
    const sp = req.nextUrl.searchParams;
    const idParam = sp.get("id");

    const settingsRows = await queryRows<{
      parName: string;
      parAdd: string;
      pp: string;
      vic1: string;
      vic2: string;
      vic3: string;
    }>(
      "SELECT COALESCE(parName,'') AS parName, COALESCE(parAdd,'') AS parAdd, COALESCE(pp,'') AS pp, COALESCE(vic1,'') AS vic1, COALESCE(vic2,'') AS vic2, COALESCE(vic3,'') AS vic3 FROM tblparishsettings WHERE parCode = ? LIMIT 1",
      [user.parCode]
    );
    const s = settingsRows[0];
    const signatories = [s?.pp, s?.vic1, s?.vic2, s?.vic3].filter((x): x is string => Boolean(x && x.trim()));
    const cemeteries =
      book === "death"
        ? (await queryRows<{ cemetery: string }>("SELECT cemetery FROM cemetery ORDER BY cemetery ASC")).map(
            (r) => r.cemetery
          )
        : [];

    if (idParam) {
      const rows = await queryRows(`SELECT * FROM \`${cfg.table}\` WHERE id = ? LIMIT 1`, [Number(idParam)]);
      if (!rows[0]) return NextResponse.json({ error: "Record not found." }, { status: 404 });
      return NextResponse.json({ record: rows[0], parish: s ?? null, signatories, cemeteries });
    }

    const q = (sp.get("q") ?? "").trim();
    const countRows = await queryRows<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM \`${cfg.table}\``);
    const totalCount = Number(countRows[0]?.cnt ?? 0);

    let records: unknown[];
    if (q) {
      const like = `%${q}%`;
      const whereClause = cfg.searchCols.map((c) => `COALESCE(\`${c}\`,'') LIKE ?`).join(" OR ");
      const params = cfg.searchCols.map(() => like);
      records = await queryRows(
        `SELECT * FROM \`${cfg.table}\` WHERE ${whereClause} ORDER BY \`${cfg.orderCol}\` ASC LIMIT 80`,
        params
      );
    } else {
      records = await queryRows(
        `SELECT * FROM \`${cfg.table}\` ORDER BY id DESC LIMIT 60`
      );
    }

    return NextResponse.json({
      book,
      totalCount,
      records,
      parish: s ?? null,
      signatories,
      cemeteries,
      canDelete: cfg.canDelete,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed loading book records." },
      { status: getOfficeErrorStatus(err) }
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ book: string }> }
) {
  const auth = await requireOfficeUser();
  if ("error" in auth) return auth.error;
  const { user } = auth;
  const { book } = await context.params;

  try {
    const body = (await req.json()) as Record<string, unknown>;

    if (book === "bonorum") {
      const tbldisburseID = Number(body.tbldisburseID ?? 0);
      if (!tbldisburseID) {
        return NextResponse.json({ error: "Missing disbursement item ID." }, { status: 400 });
      }
      const location = String(body.location ?? "");
      const quantity = Number(body.quantity ?? 1) || 1;
      const description = String(body.description ?? "");
      const donation = String(body.donation ?? "");
      const remarks = String(body.remarks ?? "");
      const particulars = body.particulars !== undefined ? String(body.particulars) : undefined;

      if (particulars !== undefined) {
        await execSql("UPDATE tbldisburse SET particulars = ? WHERE ID = ?", [particulars, tbldisburseID]);
      }

      const existing = await queryRows<{ ID: number }>(
        "SELECT ID FROM tblbonorum WHERE tbldisburseID = ? LIMIT 1",
        [tbldisburseID]
      );
      if (existing[0]) {
        await execSql(
          "UPDATE tblbonorum SET location = ?, quantity = ?, description = ?, donation = ?, remarks = ? WHERE ID = ?",
          [location, quantity, description, donation, remarks, existing[0].ID]
        );
      } else {
        await execSql(
          "INSERT INTO tblbonorum (tbldisburseID, location, quantity, description, donation, remarks) VALUES (?, ?, ?, ?, ?, ?)",
          [tbldisburseID, location, quantity, description, donation, remarks]
        );
      }
      return NextResponse.json({ ok: true });
    }

    if (!isSacramentalBook(book)) {
      return NextResponse.json({ error: "Unknown book." }, { status: 404 });
    }
    const cfg = BOOK_CONFIG[book];

    const settingsRows = await queryRows<{ parName: string; parAdd: string }>(
      "SELECT parName, parAdd FROM tblparishsettings WHERE parCode = ? LIMIT 1",
      [user.parCode]
    );

    const cols: string[] = [];
    const vals: unknown[] = [];
    for (const col of cfg.columns) {
      if (col === "parishname") {
        cols.push(col);
        vals.push(body[col] ?? settingsRows[0]?.parName ?? "San Pedro Bautista Parish");
      } else if (col === "parishadd") {
        cols.push(col);
        vals.push(body[col] ?? settingsRows[0]?.parAdd ?? "");
      } else if (body[col] !== undefined) {
        cols.push(col);
        const v = body[col];
        vals.push(v === "" ? null : v);
      }
    }

    const colSql = cols.map((c) => `\`${c}\``).join(", ");
    const placeholders = cols.map(() => "?").join(", ");
    const ins = await execSql(
      `INSERT INTO \`${cfg.table}\` (${colSql}) VALUES (${placeholders})`,
      vals
    );
    const created = await queryRows(`SELECT * FROM \`${cfg.table}\` WHERE id = ? LIMIT 1`, [
      ins.insertId,
    ]);
    return NextResponse.json({ record: created[0] }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed saving record." },
      { status: getOfficeErrorStatus(err) }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ book: string }> }
) {
  const auth = await requireOfficeUser();
  if ("error" in auth) return auth.error;
  const { book } = await context.params;

  if (!isSacramentalBook(book)) {
    return NextResponse.json({ error: "Unknown book." }, { status: 404 });
  }
  const cfg = BOOK_CONFIG[book];

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const id = Number(body.id ?? 0);
    if (!id) return NextResponse.json({ error: "Missing record ID." }, { status: 400 });

    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const col of cfg.columns) {
      if (Object.prototype.hasOwnProperty.call(body, col)) {
        sets.push(`\`${col}\` = ?`);
        vals.push(body[col] === "" ? null : body[col]);
      }
    }
    if (sets.length === 0) {
      return NextResponse.json({ error: "No editable fields provided." }, { status: 400 });
    }
    vals.push(id);
    await execSql(`UPDATE \`${cfg.table}\` SET ${sets.join(", ")} WHERE id = ?`, vals);
    const updated = await queryRows(`SELECT * FROM \`${cfg.table}\` WHERE id = ? LIMIT 1`, [id]);
    return NextResponse.json({ record: updated[0] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed updating record." },
      { status: getOfficeErrorStatus(err) }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ book: string }> }
) {
  const auth = await requireOfficeUser();
  if ("error" in auth) return auth.error;
  const { book } = await context.params;

  if (!isSacramentalBook(book) || !BOOK_CONFIG[book].canDelete) {
    return NextResponse.json({ error: "Delete is only allowed on Liber Defunctorum." }, { status: 403 });
  }

  try {
    const id = Number(req.nextUrl.searchParams.get("id") ?? 0);
    if (!id) return NextResponse.json({ error: "Missing record ID." }, { status: 400 });
    await execSql("DELETE FROM `death` WHERE id = ?", [id]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed deleting record." },
      { status: getOfficeErrorStatus(err) }
    );
  }
}
