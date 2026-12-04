import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { massIntentions, massSchedules } from "@/db/schema/masses";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { generateMassIntentionSheetPdf } from "@/lib/pdf/mass-intention-sheet";
import { toPhtDateString } from "@/lib/time";
import { isValidCalendarDate, isValidUuid } from "@/lib/time-slots";

export async function GET(req: NextRequest) {
  try {
    await requireStaffCapability(req, "masses:read");
    const date = req.nextUrl.searchParams.get("date") || toPhtDateString();
    if (!isValidCalendarDate(date)) {
      throw new HttpError(400, "Invalid date format; expected valid YYYY-MM-DD");
    }

    const massScheduleId = req.nextUrl.searchParams.get("massScheduleId");
    if (massScheduleId && !isValidUuid(massScheduleId)) {
      throw new HttpError(400, "Invalid massScheduleId");
    }

    const format = req.nextUrl.searchParams.get("format") || "json";

    const conditions = [
      eq(massIntentions.targetMassDate, date),
      inArray(massIntentions.status, ["CONFIRMED", "OFFERED"]),
    ];
    if (massScheduleId) {
      conditions.push(eq(massIntentions.massScheduleId, massScheduleId));
    }

    const db = getDb();
    const [items, schedRows] = await Promise.all([
      db
        .select()
        .from(massIntentions)
        .where(and(...conditions))
        .orderBy(asc(massIntentions.targetMassTime), asc(massIntentions.intentionType)),
      massScheduleId
        ? db
            .select({ title: massSchedules.title, startTimePht: massSchedules.startTimePht })
            .from(massSchedules)
            .where(eq(massSchedules.id, massScheduleId))
            .limit(1)
        : Promise.resolve([]),
    ]);

    const sched = schedRows[0];
    const scheduleLabel = sched
      ? `${sched.title} (${sched.startTimePht.slice(0, 5)} PHT)`
      : undefined;

    if (format === "pdf") {
      const pdfBytes = await generateMassIntentionSheetPdf(date, items, { scheduleLabel });
      return new NextResponse(Buffer.from(pdfBytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="mass-intentions-${date}.pdf"`,
        },
      });
    }

    return jsonOk({ date, scheduleLabel: scheduleLabel ?? null, items });
  } catch (err) {
    return jsonError(err);
  }
}
