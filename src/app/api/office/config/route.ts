import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import {
  execSql,
  getOfficeErrorStatus,
  isOfficeMirrorMode,
  OfficeReadOnlyError,
  queryRows,
} from "@/lib/office/db";
import { requireOfficeUser } from "@/lib/office/session";
import { md5Hex } from "@/lib/office/hash";
import { parseMoneyInput, toManilaDateMMDDYYYY } from "@/lib/office/utils";

const execFileAsync = promisify(execFile);

export async function GET(req: NextRequest) {
  const auth = await requireOfficeUser();
  if ("error" in auth) return auth.error;
  const { user } = auth;
  const section = req.nextUrl.searchParams.get("section") || "parish";

  try {
    if (section === "parish" || section === "finance") {
      const rows = await queryRows("SELECT * FROM tblparishsettings WHERE parCode = ? LIMIT 1", [
        user.parCode,
      ]);
      const trialBalance = await queryRows(
        "SELECT * FROM tbltrialbalance WHERE parCode = ? ORDER BY ID DESC LIMIT 24",
        [user.parCode]
      );
      return NextResponse.json({ settings: rows[0] ?? null, trialBalance });
    }
    if (section === "schedule") {
      const rows = await queryRows(
        "SELECT ID, parCode, item, COALESCE(value,'') AS value FROM tblsched WHERE parCode = ? ORDER BY ID ASC",
        [user.parCode]
      );
      return NextResponse.json({ schedules: rows });
    }
    if (section === "accounts") {
      const [codes, items] = await Promise.all([
        queryRows("SELECT ID, category, chrono, code, codeName FROM tblcode ORDER BY category, chrono ASC"),
        queryRows("SELECT ID, category, codeID, subCode, codeItemName, COALESCE(descriptions,'') AS descriptions FROM tblcodeitems ORDER BY category, codeID, subCode ASC"),
      ]);
      return NextResponse.json({ codes, items });
    }
    if (section === "cemeteries") {
      const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
      const rows = q
        ? await queryRows("SELECT id, cemetery FROM cemetery WHERE cemetery LIKE ? ORDER BY cemetery ASC", [
            `%${q}%`,
          ])
        : await queryRows("SELECT id, cemetery FROM cemetery ORDER BY cemetery ASC");
      return NextResponse.json({ cemeteries: rows });
    }
    if (section === "backup") {
      const rows = await queryRows<{ formatted: string | null }>(
        "SELECT DATE_FORMAT(date, '%M %d, %Y - %h:%i %p') AS formatted FROM tblbackup ORDER BY id DESC LIMIT 1"
      );
      return NextResponse.json({
        lastBackup: rows[0]?.formatted ?? null,
        backupDir: getEnv().PARISHDB_BACKUP_DIR,
        expectedFilename: `CaceresBackup_${toManilaDateMMDDYYYY()}.sql`,
      });
    }
    if (section === "staff") {
      const pos = user.position.trim().toLowerCase();
      if (pos !== "parish priest" && pos !== "oeconomus") {
        return NextResponse.json({ error: "Restricted to Parish Priest or Oeconomus." }, { status: 403 });
      }
      const users = await queryRows(
        "SELECT ID, parCode, username, fullName, position, approved FROM admin ORDER BY approved DESC, position ASC, fullName ASC"
      );
      const settings = await queryRows("SELECT * FROM tblparishsettings LIMIT 1");
      return NextResponse.json({ users, settings: settings[0] ?? null });
    }

    return NextResponse.json({ error: "Unknown configuration section." }, { status: 404 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed loading configuration." },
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

    if (action === "saveParishInfo") {
      const pp = String(body.pp ?? "").trim();
      const vic1 = String(body.vic1 ?? "").trim();
      const vic2 = String(body.vic2 ?? "").trim();
      const vic3 = String(body.vic3 ?? "").trim();
      await execSql(
        "UPDATE tblparishsettings SET pp = ?, vic1 = ?, vic2 = ?, vic3 = ? WHERE parCode = ?",
        [pp, vic1, vic2, vic3, user.parCode]
      );
      return NextResponse.json({ ok: true });
    }

    if (action === "saveFinance") {
      const field = String(body.field ?? "");
      const allowed = new Set(["arStart", "cvStart", "genFund", "conFund"]);
      if (!allowed.has(field)) {
        return NextResponse.json({ error: "Invalid finance setting." }, { status: 400 });
      }
      const numVal = parseMoneyInput(body.value);
      const currentRows = await queryRows<Record<string, number>>(
        `SELECT COALESCE(\`${field}\`,0) AS val FROM tblparishsettings WHERE parCode = ? LIMIT 1`,
        [user.parCode]
      );
      if (Number(currentRows[0]?.val ?? 0) !== 0) {
        return NextResponse.json(
          { error: "This starting value is already locked because it has been set." },
          { status: 400 }
        );
      }
      await execSql(`UPDATE tblparishsettings SET \`${field}\` = ? WHERE parCode = ?`, [
        numVal,
        user.parCode,
      ]);
      return NextResponse.json({ ok: true });
    }

    if (action === "saveSchedule") {
      const id = Number(body.id ?? 0);
      const item = String(body.item ?? "").trim();
      const value = String(body.value ?? "").trim();
      if (!id && item) {
        await execSql("INSERT INTO tblsched (parCode, item, value) VALUES (?, ?, ?)", [
          user.parCode,
          item,
          value,
        ]);
      } else if (id) {
        if (!value && !["Weekdays", "Saturdays", "Sundays"].includes(item)) {
          await execSql("DELETE FROM tblsched WHERE ID = ?", [id]);
        } else {
          await execSql("UPDATE tblsched SET value = ? WHERE ID = ?", [value, id]);
        }
      }
      return NextResponse.json({ ok: true });
    }

    if (action === "addCemetery") {
      const name = String(body.name ?? "").trim();
      if (!name) return NextResponse.json({ error: "Cemetery name is required." }, { status: 400 });
      await execSql("INSERT INTO cemetery (cemetery) VALUES (?)", [name]);
      return NextResponse.json({ ok: true });
    }

    if (action === "changePassword") {
      const oldPass = String(body.oldPassword ?? "");
      const newPass = String(body.newPassword ?? "");
      const confirmPass = String(body.confirmPassword ?? "");
      if (!oldPass || !newPass) {
        return NextResponse.json({ error: "All password fields are required." }, { status: 400 });
      }
      if (newPass !== confirmPass) {
        return NextResponse.json({ error: "New password and confirmation do not match." }, { status: 400 });
      }
      const rows = await queryRows<{ password: string }>(
        "SELECT password FROM admin WHERE ID = ? LIMIT 1",
        [user.userID]
      );
      if (rows[0]?.password !== md5Hex(oldPass)) {
        return NextResponse.json({ error: "Current password does not match." }, { status: 400 });
      }
      await execSql("UPDATE admin SET password = ? WHERE ID = ?", [md5Hex(newPass), user.userID]);
      return NextResponse.json({ ok: true });
    }

    if (action === "backup") {
      if (isOfficeMirrorMode()) {
        throw new OfficeReadOnlyError();
      }
      const env = getEnv();
      const dbUrl = new URL(env.PARISHDB_URL ?? "mysql://root@127.0.0.1:3306/parishdb");
      const dbName = dbUrl.pathname.replace(/^\//, "") || "parishdb";
      const filename = `CaceresBackup_${toManilaDateMMDDYYYY()}.sql`;
      const backupDir = env.PARISHDB_BACKUP_DIR;
      fs.mkdirSync(backupDir, { recursive: true });
      const outPath = path.join(backupDir, filename);

      const mysqldumpPath = "C:\\xampp\\mysql\\bin\\mysqldump.exe";
      if (!fs.existsSync(mysqldumpPath)) {
        return NextResponse.json(
          { error: `mysqldump not found at ${mysqldumpPath}.` },
          { status: 500 }
        );
      }

      const args = [
        `-h${dbUrl.hostname}`,
        `-P${dbUrl.port || "3306"}`,
        `-u${decodeURIComponent(dbUrl.username || "root")}`,
        ...(dbUrl.password ? [`-p${decodeURIComponent(dbUrl.password)}`] : []),
        "--routines",
        "--triggers",
        "--single-transaction",
        `--result-file=${outPath}`,
        dbName,
      ];
      await execFileAsync(mysqldumpPath, args);

      const check = await queryRows<{ id: number }>("SELECT id FROM tblbackup LIMIT 1");
      if (check[0]) {
        await execSql("UPDATE tblbackup SET date = NOW()");
      } else {
        await execSql("INSERT INTO tblbackup (date) VALUES (NOW())");
      }

      const latest = await queryRows<{ formatted: string }>(
        "SELECT DATE_FORMAT(date, '%M %d, %Y - %h:%i %p') AS formatted FROM tblbackup ORDER BY id DESC LIMIT 1"
      );
      return NextResponse.json({
        ok: true,
        filename,
        savedTo: outPath,
        sizeBytes: fs.statSync(outPath).size,
        lastBackup: latest[0]?.formatted ?? null,
      });
    }

    if (action === "staffUpdate") {
      const pos = user.position.trim().toLowerCase();
      if (pos !== "parish priest" && pos !== "oeconomus") {
        return NextResponse.json({ error: "Not authorized." }, { status: 403 });
      }
      const targetId = Number(body.id ?? 0);
      const approved = Number(body.approved) === 1 ? 1 : 0;
      const newPassword = String(body.newPassword ?? "");
      if (!targetId) return NextResponse.json({ error: "Missing user ID." }, { status: 400 });
      if (newPassword) {
        await execSql("UPDATE admin SET approved = ?, password = ? WHERE ID = ?", [
          approved,
          md5Hex(newPassword),
          targetId,
        ]);
      } else {
        await execSql("UPDATE admin SET approved = ? WHERE ID = ?", [approved, targetId]);
      }
      return NextResponse.json({ ok: true });
    }

    if (action === "staffCreate") {
      const pos = user.position.trim().toLowerCase();
      if (pos !== "parish priest" && pos !== "oeconomus") {
        return NextResponse.json({ error: "Not authorized." }, { status: 403 });
      }
      const fullName = String(body.fullName ?? "").trim();
      const username = String(body.username ?? "").trim();
      const position = String(body.position ?? "Secretary").trim();
      const password = String(body.password ?? "");
      if (!fullName || !username || !password) {
        return NextResponse.json({ error: "Full name, username, and password are required." }, { status: 400 });
      }
      if (pos === "oeconomus" && position.toLowerCase() === "parish priest") {
        await execSql("UPDATE admin SET approved = 0 WHERE parCode = ? AND position = 'Parish Priest'", [
          user.parCode,
        ]);
      }
      await execSql(
        "INSERT INTO admin (parCode, username, password, fullName, position, approved) VALUES (?, ?, ?, ?, ?, 1)",
        [user.parCode, username, md5Hex(password), fullName, position]
      );
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Configuration update failed." },
      { status: getOfficeErrorStatus(err) }
    );
  }
}
