import { NextRequest, NextResponse } from "next/server";
import { getOfficeErrorStatus, queryRows } from "@/lib/office/db";
import { createOfficeSessionToken, OFFICE_SESSION_COOKIE } from "@/lib/office/session";
import { md5Hex } from "@/lib/office/hash";
import { getRoleHomePath } from "@/lib/office/utils";

export async function GET() {
  try {
    const backupRows = await queryRows<{ formatted: string | null }>(
      "SELECT DATE_FORMAT(date, '%M %d, %Y - %h:%i %p') AS formatted FROM tblbackup ORDER BY id DESC LIMIT 1"
    );
    const parishRows = await queryRows<{ parCode: string; parName: string }>(
      "SELECT parCode, parName FROM tblparishsettings LIMIT 1"
    );
    return NextResponse.json({
      lastBackup: backupRows[0]?.formatted ?? null,
      parCode: parishRows[0]?.parCode ?? "spbp",
      parName: parishRows[0]?.parName ?? "San Pedro Bautista Parish",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Database unavailable" },
      { status: getOfficeErrorStatus(err) }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      parCode?: string;
      username?: string;
      password?: string;
    };
    const parCode = (body.parCode ?? "").trim();
    const username = (body.username ?? "").trim();
    const password = body.password ?? "";

    if (!parCode || !username || !password) {
      return NextResponse.json(
        { error: "Parish code, username, and password are required." },
        { status: 400 }
      );
    }

    const passHash = md5Hex(password);
    const rows = await queryRows<{
      ID: number;
      parCode: string;
      username: string;
      fullName: string;
      position: string;
      approved: number;
    }>(
      "SELECT ID, parCode, username, fullName, position, approved FROM admin WHERE parCode = ? AND username = ? AND password = ? LIMIT 1",
      [parCode, username, passHash]
    );

    const row = rows[0];
    if (!row) {
      return NextResponse.json({ error: "Wrong username, parish code, or password." }, { status: 401 });
    }

    if (Number(row.approved) !== 1) {
      const msg =
        row.position === "Parish Priest"
          ? "You are not approved yet! Ask the Oeconomus for approval."
          : "You are not approved yet! Ask your Parish Priest for approval.";
      return NextResponse.json({ error: msg }, { status: 403 });
    }

    const user = {
      userID: Number(row.ID),
      parCode: row.parCode,
      username: row.username,
      fullName: row.fullName,
      position: row.position,
      approved: Number(row.approved),
    };

    const token = createOfficeSessionToken(user);
    const res = NextResponse.json({
      user,
      redirectTo: getRoleHomePath(user.position),
    });
    res.cookies.set(OFFICE_SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 12,
      secure: req.nextUrl.protocol === "https:",
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Login failed." },
      { status: getOfficeErrorStatus(err) }
    );
  }
}
