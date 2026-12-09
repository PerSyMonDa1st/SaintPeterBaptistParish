import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { and, eq, gt } from "drizzle-orm";
import { getDb } from "@/db";
import { staffSessions, staffUsers } from "@/db/schema/auth";
import { ministries } from "@/db/schema/base-lookup";
import type { StaffRole } from "@/db/schema/common";
import { getEnv } from "@/lib/env";
import { HttpError } from "@/lib/http";
import { extractClientIp } from "@/lib/rate-limit";

export const SESSION_COOKIE_NAME = "spbp_staff_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

export interface StaffSessionUser {
  id: string;
  email: string;
  fullName: string;
  honorific: string | null;
  titleLabel: string | null;
  role: StaffRole;
  ministryId: string | null;
  ministryName: string | null;
  sessionId: string;
}

function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createStaffSession(
  staffUserId: string,
  req?: NextRequest
): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = randomBytes(32).toString("base64url");
  const sessionId = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await getDb().insert(staffSessions).values({
    id: sessionId,
    staffUserId,
    expiresAt,
    ipAddress: req ? extractClientIp(req.headers) : null,
    userAgent: req?.headers.get("user-agent") ?? null,
  });

  return { rawToken, expiresAt };
}

export async function deleteStaffSession(rawToken: string): Promise<void> {
  await getDb().delete(staffSessions).where(eq(staffSessions.id, hashSessionToken(rawToken)));
}

export const getCurrentStaffUser = cache(async (): Promise<StaffSessionUser | null> => {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;

  const sessionId = hashSessionToken(rawToken);
  const rows = await getDb()
    .select({
      id: staffUsers.id,
      email: staffUsers.email,
      fullName: staffUsers.fullName,
      honorific: staffUsers.honorific,
      titleLabel: staffUsers.titleLabel,
      role: staffUsers.role,
      ministryId: staffUsers.ministryId,
      ministryName: ministries.name,
      isActive: staffUsers.isActive,
      sessionId: staffSessions.id,
    })
    .from(staffSessions)
    .innerJoin(staffUsers, eq(staffSessions.staffUserId, staffUsers.id))
    .leftJoin(ministries, eq(staffUsers.ministryId, ministries.id))
    .where(and(eq(staffSessions.id, sessionId), gt(staffSessions.expiresAt, new Date())))
    .limit(1);

  const user = rows[0];
  if (!user || !user.isActive) return null;

  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    honorific: user.honorific,
    titleLabel: user.titleLabel,
    role: user.role,
    ministryId: user.ministryId,
    ministryName: user.ministryName,
    sessionId: user.sessionId,
  };
});

export function assertSameOrigin(req: NextRequest): void {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return;

  const origin = req.headers.get("origin");
  if (!origin) return;

  const host = req.headers.get("host");
  const expectedBase = new URL(getEnv().APP_BASE_URL);
  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    throw new HttpError(403, "Invalid CSRF origin header");
  }
  if (originUrl.host !== host && originUrl.host !== expectedBase.host) {
    throw new HttpError(403, "CSRF origin check failed");
  }
}

export function buildSessionCookieOptions(expiresAt: Date) {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: getEnv().APP_BASE_URL.startsWith("https://"),
    path: "/",
    expires: expiresAt,
  };
}
