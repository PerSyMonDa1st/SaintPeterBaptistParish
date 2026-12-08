import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { staffUsers } from "@/db/schema/auth";
import { verifyPassword } from "@/lib/auth/password";
import { assertSameOrigin, buildSessionCookieOptions, createStaffSession } from "@/lib/auth/session";
import { HttpError, jsonError } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const body = loginSchema.parse(await req.json());
    const normalizedEmail = body.email.trim().toLowerCase();

    const accountRate = checkRateLimit(`login-email:${normalizedEmail}`, 10, 5 * 60_000);
    if (!accountRate.allowed) {
      return NextResponse.json(
        { error: "Too many login attempts for this account. Please try again later." },
        { status: 429, headers: { "Retry-After": String(accountRate.retryAfterSec) } }
      );
    }

    const rows = await getDb()
      .select()
      .from(staffUsers)
      .where(eq(staffUsers.email, normalizedEmail))
      .limit(1);

    const user = rows[0];
    if (!user || !user.isActive) {
      throw new HttpError(401, "Invalid email or password");
    }

    const ok = await verifyPassword(body.password, user.passwordHash);
    if (!ok) {
      throw new HttpError(401, "Invalid email or password");
    }

    const { rawToken, expiresAt } = await createStaffSession(user.id, req);
    const res = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        ministryId: user.ministryId,
      },
    });
    res.cookies.set({ ...buildSessionCookieOptions(expiresAt), value: rawToken });
    return res;
  } catch (err) {
    return jsonError(err);
  }
}
