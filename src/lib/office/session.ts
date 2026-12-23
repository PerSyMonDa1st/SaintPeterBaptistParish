import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getCurrentStaffUser } from "@/lib/auth/session";
import { getEnv } from "@/lib/env";
import { isOfficeMirrorMode, queryRows } from "./db";

export const OFFICE_SESSION_COOKIE = "spbp_office_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

export interface OfficeUser {
  userID: number;
  parCode: string;
  username: string;
  fullName: string;
  position: string;
  approved: number;
  readOnly?: boolean;
}

interface SessionPayload {
  userID: number;
  parCode: string;
  username: string;
  fullName: string;
  position: string;
  exp: number;
}

function getSigningSecret(): string {
  return getEnv().QR_SIGNING_SECRET;
}

function sign(data: string): string {
  return crypto.createHmac("sha256", getSigningSecret()).update(data).digest("base64url");
}

export function createOfficeSessionToken(user: OfficeUser): string {
  const payload: SessionPayload = {
    userID: user.userID,
    parCode: user.parCode,
    username: user.username,
    fullName: user.fullName,
    position: user.position,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = sign(encoded);
  return `${encoded}.${sig}`;
}

export function verifyOfficeSessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = sign(encoded);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
    if (!payload.userID || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export async function getCurrentOfficeUser(): Promise<OfficeUser | null> {
  if (isOfficeMirrorMode()) {
    try {
      const staff = await getCurrentStaffUser();
      if (!staff) return null;
      let parCode = "spbp";
      try {
        const rows = await queryRows<{ parCode: string }>(
          "SELECT parCode FROM tblparishsettings LIMIT 1"
        );
        if (rows[0]?.parCode) parCode = rows[0].parCode;
      } catch {
        // Mirror may not be initialized or synced yet; fall back to default parish code
      }
      const position =
        staff.role === "SUPER_ADMIN" || staff.role === "PARISH_PRIEST"
          ? "Parish Priest"
          : "Secretary";
      return {
        userID: 0,
        parCode,
        username: staff.email,
        fullName: staff.fullName,
        position,
        approved: 1,
        readOnly: true,
      };
    } catch {
      return null;
    }
  }

  try {
    const store = await cookies();
    const token = store.get(OFFICE_SESSION_COOKIE)?.value;
    const payload = verifyOfficeSessionToken(token);
    if (!payload) return null;

    const rows = await queryRows<{
      ID: number;
      parCode: string;
      username: string;
      fullName: string;
      position: string;
      approved: number;
    }>(
      "SELECT ID, parCode, username, fullName, position, approved FROM admin WHERE ID = ? LIMIT 1",
      [payload.userID]
    );
    const row = rows[0];
    if (!row || Number(row.approved) !== 1) return null;
    return {
      userID: Number(row.ID),
      parCode: row.parCode,
      username: row.username,
      fullName: row.fullName,
      position: row.position,
      approved: Number(row.approved),
    };
  } catch {
    return null;
  }
}

export async function requireOfficeUser(
  allowedPositions?: string[]
): Promise<{ user: OfficeUser } | { error: NextResponse }> {
  const user = await getCurrentOfficeUser();
  if (!user) {
    return {
      error: NextResponse.json({ error: "Please sign in to the Local Office Portal." }, { status: 401 }),
    };
  }
  if (allowedPositions && allowedPositions.length > 0) {
    const pos = user.position.trim().toLowerCase();
    const allowed = allowedPositions.some((p) => p.trim().toLowerCase() === pos);
    if (!allowed) {
      return {
        error: NextResponse.json({ error: "You do not have permission for this action." }, { status: 403 }),
      };
    }
  }
  return { user };
}
