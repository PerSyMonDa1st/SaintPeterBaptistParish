import { NextRequest, NextResponse } from "next/server";
import { getOfficeErrorStatus } from "@/lib/office/db";
import {
  getAnnualReport,
  getCuriaReport,
  getDailyReport,
  getGeneralLedger,
  getMonthlyReport,
  getRemittanceReport,
  getSubsidiaryLedger,
  saveRemittanceValue,
} from "@/lib/office/reports";
import { requireOfficeUser } from "@/lib/office/session";
import {
  toManilaDateYYYYMMDD,
  toManilaMonthYYYYMM,
} from "@/lib/office/utils";

export async function GET(req: NextRequest) {
  const auth = await requireOfficeUser();
  if ("error" in auth) return auth.error;
  const { user } = auth;

  try {
    const sp = req.nextUrl.searchParams;
    const type = sp.get("type") || "daily";

    if (type === "daily") {
      const date = sp.get("date") || toManilaDateYYYYMMDD();
      const scopeRaw = sp.get("scope") || "inc";
      const scope = (["inc", "dis", "both", "conso", "all"].includes(scopeRaw) ? scopeRaw : "inc") as
        | "inc"
        | "dis"
        | "both"
        | "conso"
        | "all";
      return NextResponse.json(await getDailyReport(user.parCode, user.userID, date, scope));
    }
    if (type === "monthly") {
      const month = sp.get("month") || toManilaMonthYYYYMM();
      return NextResponse.json(await getMonthlyReport(user.parCode, month));
    }
    if (type === "history" || type === "general") {
      const date = sp.get("date") || toManilaDateYYYYMMDD();
      const mode = sp.get("mode") === "month" ? "month" : "day";
      return NextResponse.json(await getGeneralLedger(user.parCode, date, mode));
    }
    if (type === "subsidiary") {
      const month = sp.get("month") || toManilaMonthYYYYMM();
      const category = sp.get("category") === "dis" ? "dis" : "inc";
      const code = sp.get("code") || undefined;
      const codeItemId = sp.get("codeItemId") ? Number(sp.get("codeItemId")) : undefined;
      return NextResponse.json(
        await getSubsidiaryLedger(user.parCode, month, category, code, codeItemId)
      );
    }
    if (type === "annual") {
      const year = sp.get("year") || toManilaMonthYYYYMM().slice(0, 4);
      return NextResponse.json(await getAnnualReport(user.parCode, year));
    }
    if (type === "remittance") {
      const month = sp.get("month") || toManilaMonthYYYYMM();
      return NextResponse.json(await getRemittanceReport(user.parCode, month));
    }
    if (type === "curia") {
      const month = sp.get("month") || toManilaMonthYYYYMM();
      return NextResponse.json(await getCuriaReport(user.parCode, month));
    }

    return NextResponse.json({ error: `Unknown report type: ${type}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed generating report." },
      { status: getOfficeErrorStatus(err) }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireOfficeUser();
  if ("error" in auth) return auth.error;
  const { user } = auth;

  try {
    const body = (await req.json()) as {
      action?: string;
      monRemit?: string;
      month?: string;
      category?: string;
      field?: "details" | "amount";
      value?: string | number;
    };
    if (body.action === "saveRemitValue") {
      const monRemit = String(body.monRemit ?? "");
      const category = String(body.category ?? "");
      const field = body.field === "details" ? "details" : "amount";
      await saveRemittanceValue(user.parCode, monRemit, category, field, body.value ?? "");
      const yyyyMm = body.month || `${monRemit.slice(3, 7)}-${monRemit.slice(0, 2)}`;
      return NextResponse.json(await getRemittanceReport(user.parCode, yyyyMm));
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed saving remittance entry." },
      { status: getOfficeErrorStatus(err) }
    );
  }
}
