import { NextResponse } from "next/server";
import { requireOfficeUser } from "@/lib/office/session";

export async function GET() {
  const auth = await requireOfficeUser();
  if ("error" in auth) return auth.error;
  return NextResponse.json({ user: auth.user });
}
