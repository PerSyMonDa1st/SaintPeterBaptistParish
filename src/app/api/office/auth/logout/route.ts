import { NextResponse } from "next/server";
import { OFFICE_SESSION_COOKIE } from "@/lib/office/session";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(OFFICE_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
