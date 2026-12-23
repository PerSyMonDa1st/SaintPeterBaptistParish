import { NextRequest, NextResponse } from "next/server";
import { execSql, getOfficeErrorStatus, getTableColumns, queryRows, tableExists } from "@/lib/office/db";
import { requireOfficeUser } from "@/lib/office/session";

const SECTION_TABLE_MAP: Record<string, { table: string; nameCol: string; label: string }> = {
  barangays: { table: "laybrgy", nameCol: "nameBrgy", label: "Barangays" },
  organizations: { table: "layorg", nameCol: "orgName", label: "Religious Organizations & Ministries" },
  programs: { table: "layform", nameCol: "formName", label: "Programs, Formations & Activities" },
  registration: { table: "laysourceliving", nameCol: "livingItems", label: "Parishioner Setup & Source of Living" },
};

export async function GET(req: NextRequest) {
  const auth = await requireOfficeUser();
  if ("error" in auth) return auth.error;

  const section = req.nextUrl.searchParams.get("section") || "barangays";
  const cfg = SECTION_TABLE_MAP[section];
  if (!cfg) return NextResponse.json({ error: "Unknown section." }, { status: 404 });

  try {
    const exists = await tableExists(cfg.table);
    if (!exists) {
      return NextResponse.json({
        section,
        table: cfg.table,
        available: false,
        note: `Table "${cfg.table}" is not initialized in this parishdb instance yet. Old parElec references it, so this screen stays safely read-only until initialized.`,
        rows: [],
        columns: [],
      });
    }
    const cols = await getTableColumns(cfg.table);
    const hasParCode = cols.some((c) => c.toLowerCase() === "parcode");
    const rows = hasParCode
      ? await queryRows(`SELECT * FROM \`${cfg.table}\` WHERE parCode = ? ORDER BY ID ASC`, [
          auth.user.parCode,
        ])
      : await queryRows(`SELECT * FROM \`${cfg.table}\` ORDER BY ID ASC`);

    return NextResponse.json({ section, table: cfg.table, available: true, columns: cols, rows });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed loading parishioners setup." },
      { status: getOfficeErrorStatus(err) }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireOfficeUser();
  if ("error" in auth) return auth.error;

  try {
    const body = (await req.json()) as {
      section?: string;
      action?: "create" | "update" | "delete";
      id?: number;
      name?: string;
    };
    const section = String(body.section ?? "barangays");
    const cfg = SECTION_TABLE_MAP[section];
    if (!cfg) return NextResponse.json({ error: "Unknown section." }, { status: 404 });

    const exists = await tableExists(cfg.table);
    if (!exists) {
      return NextResponse.json(
        { error: `Table "${cfg.table}" does not exist in parishdb yet.` },
        { status: 400 }
      );
    }
    const cols = await getTableColumns(cfg.table);
    const hasParCode = cols.some((c) => c.toLowerCase() === "parcode");

    if (body.action === "create") {
      const name = String(body.name ?? "").trim();
      if (!name) return NextResponse.json({ error: "Name is required." }, { status: 400 });
      if (hasParCode) {
        await execSql(`INSERT INTO \`${cfg.table}\` (parCode, \`${cfg.nameCol}\`) VALUES (?, ?)`, [
          auth.user.parCode,
          name,
        ]);
      } else {
        await execSql(`INSERT INTO \`${cfg.table}\` (\`${cfg.nameCol}\`) VALUES (?)`, [name]);
      }
      return NextResponse.json({ ok: true });
    }
    if (body.action === "update" && body.id) {
      const name = String(body.name ?? "").trim();
      if (!name) return NextResponse.json({ error: "Name is required." }, { status: 400 });
      await execSql(`UPDATE \`${cfg.table}\` SET \`${cfg.nameCol}\` = ? WHERE ID = ?`, [
        name,
        Number(body.id),
      ]);
      return NextResponse.json({ ok: true });
    }
    if (body.action === "delete" && body.id) {
      await execSql(`DELETE FROM \`${cfg.table}\` WHERE ID = ?`, [Number(body.id)]);
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed saving entry." },
      { status: getOfficeErrorStatus(err) }
    );
  }
}
