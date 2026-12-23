import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import {
  getOfficeErrorStatus,
  getOfficeMirrorMeta,
  isOfficeMirrorMode,
  queryRows,
} from "@/lib/office/db";
import { requireOfficeUser } from "@/lib/office/session";

export async function GET() {
  const auth = await requireOfficeUser();
  if ("error" in auth) return auth.error;
  try {
    const [settingsRows, codes, codeItems, schedules, backupRows] = await Promise.all([
      queryRows("SELECT * FROM tblparishsettings WHERE parCode = ? LIMIT 1", [auth.user.parCode]),
      queryRows("SELECT ID, category, chrono, code, codeName FROM tblcode ORDER BY category, chrono ASC"),
      queryRows("SELECT ID, category, codeID, subCode, codeItemName, descriptions FROM tblcodeitems ORDER BY category, codeID, subCode ASC"),
      queryRows("SELECT ID, parCode, item, value FROM tblsched WHERE parCode = ? ORDER BY ID ASC", [auth.user.parCode]),
      queryRows<{ formatted: string | null }>(
        "SELECT DATE_FORMAT(date, '%M %d, %Y - %h:%i %p') AS formatted FROM tblbackup ORDER BY id DESC LIMIT 1"
      ),
    ]);
    const readOnly = isOfficeMirrorMode();
    const mirrorMeta = readOnly ? await getOfficeMirrorMeta() : null;
    return NextResponse.json({
      user: auth.user,
      parishSettings: settingsRows[0] ?? null,
      codes,
      codeItems,
      schedules,
      lastBackup: backupRows[0]?.formatted ?? null,
      oldGuiUrl: getEnv().OLD_GUI_URL,
      readOnly,
      mirrorMeta,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed loading bootstrap data." },
      { status: getOfficeErrorStatus(err) }
    );
  }
}
