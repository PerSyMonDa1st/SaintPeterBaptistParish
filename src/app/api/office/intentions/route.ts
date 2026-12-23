import { NextRequest, NextResponse } from "next/server";
import { getOfficeErrorStatus, queryRows } from "@/lib/office/db";
import { requireOfficeUser } from "@/lib/office/session";
import { formatTime12Hour, normalizeTimeTo24, toManilaDateYYYYMMDD } from "@/lib/office/utils";

function getSlotsForDate(
  isoDate: string,
  schedules: Array<{ item: string; value: string }>
): string[] {
  const special = schedules.find((s) => s.item === isoDate);
  if (special && special.value) {
    return special.value
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
  }
  const [y, m, d] = isoDate.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const key = dow === 0 ? "Sundays" : dow === 6 ? "Saturdays" : "Weekdays";
  const row = schedules.find((s) => s.item === key);
  if (!row || !row.value) return [];
  return row.value
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}

export async function GET(req: NextRequest) {
  const auth = await requireOfficeUser();
  if ("error" in auth) return auth.error;
  const { user } = auth;

  try {
    const sp = req.nextUrl.searchParams;
    const date = sp.get("date") || toManilaDateYYYYMMDD();
    const rawTime = sp.get("time") || "";
    const time24 = rawTime ? normalizeTimeTo24(rawTime) : "";

    const schedules = await queryRows<{ item: string; value: string }>(
      "SELECT item, COALESCE(value,'') AS value FROM tblsched WHERE parCode = ?",
      [user.parCode]
    );
    const slots = getSlotsForDate(date, schedules);

    if (!time24) {
      return NextResponse.json({
        date,
        time: "",
        slots,
        thanksgiving: [],
        petitions: [],
        souls: [],
        allSouls: [],
      });
    }

    // Match financeAjax.php:330-360 exact categorization (codeItemNameID = 7 = Mass Stipend)
    const rows = await queryRows<{ donor: string; particulars: string }>(
      `SELECT COALESCE(u.donor,'') AS donor, COALESCE(i.particulars,'') AS particulars
       FROM usedreceipt u
       INNER JOIN tblincome i ON u.ID = i.usedreceiptID
       INNER JOIN tbltime t ON i.ID = t.tblincomeID
       WHERE i.codeItemNameID = 7 AND t.date = ? AND (t.time = ? OR t.time = ?)
       ORDER BY i.particulars ASC`,
      [date, time24, formatTime12Hour(time24)]
    );

    const thanksgiving: Array<{ donor: string; particulars: string }> = [];
    const petitions: Array<{ donor: string; particulars: string }> = [];
    const souls: Array<{ donor: string; particulars: string }> = [];
    const allSouls: Array<{ donor: string; particulars: string }> = [];

    for (const r of rows) {
      const lower = r.particulars.toLowerCase();
      if (lower.startsWith("ty") || lower.includes("thank")) {
        thanksgiving.push(r);
      } else if (lower.includes("+")) {
        if (lower.includes("all souls")) allSouls.push(r);
        else souls.push(r);
      } else {
        petitions.push(r);
      }
    }

    return NextResponse.json({
      date,
      time: formatTime12Hour(time24),
      slots,
      thanksgiving,
      petitions,
      souls,
      allSouls,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed loading mass intentions." },
      { status: getOfficeErrorStatus(err) }
    );
  }
}
