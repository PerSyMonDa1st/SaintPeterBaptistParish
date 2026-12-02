import { NextRequest, NextResponse } from "next/server";
import { assertSameOrigin, deleteStaffSession, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { jsonError } from "@/lib/http";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (rawToken) {
      await deleteStaffSession(rawToken);
    }
    const wantsHtml = req.headers.get("accept")?.includes("text/html");
    const res = wantsHtml
      ? NextResponse.redirect(new URL("/admin/login", req.url), 303)
      : NextResponse.json({ ok: true });
    res.cookies.delete(SESSION_COOKIE_NAME);
    return res;
  } catch (err) {
    return jsonError(err);
  }
}
