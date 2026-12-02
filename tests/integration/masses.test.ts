import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { staffUsers } from "@/db/schema/auth";
import { massIntentions, massSchedules } from "@/db/schema/masses";
import { hashPassword } from "@/lib/auth/password";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import { generateMassIntentionSheetPdf } from "@/lib/pdf/mass-intention-sheet";
import { withTempDatabase } from "./helpers/temp-db";

const dbUrl = process.env.TEST_CLOUD_DATABASE_URL;

describe.skipIf(!dbUrl)("US4 Mass Schedules & Intentions Integration", () => {
  it("confirms Mass intentions and renders a printable celebrant intention sheet PDF", async () => {
    await withTempDatabase(dbUrl!, "masses", async ({ db }) => {
      const staffId = uuidv7();
      const scheduleId = uuidv7();
      await db.insert(staffUsers).values({
        id: staffId,
        email: `mass-${Date.now()}@spbp.local`,
        fullName: "Mass Secretary",
        passwordHash: await hashPassword("masspass123"),
        role: "SECRETARY_STAFF",
        originNode: "local",
      });
      await db.insert(massSchedules).values({
        id: scheduleId,
        title: "Sunday 9AM Mass",
        dayOfWeek: 0,
        startTimePht: "09:00:00",
        language: "Tagalog",
        originNode: "local",
      });
      const intentionId = uuidv7();
      await db.insert(massIntentions).values({
        id: intentionId,
        trackingCode: generateTrackingCode(),
        massScheduleId: scheduleId,
        targetMassDate: "2026-12-06",
        targetMassTime: "09:00:00",
        intentionType: "THANKSGIVING",
        offeredFor: "Dela Cruz Family",
        requestedByName: "Juan Dela Cruz",
        status: "CONFIRMED",
        approvedBy: staffId,
        originNode: "local",
      });

      const rows = await db
        .select()
        .from(massIntentions)
        .where(eq(massIntentions.id, intentionId));
      expect(rows).toHaveLength(1);
      const pdf = await generateMassIntentionSheetPdf("2026-12-06", rows);
      expect(pdf.byteLength).toBeGreaterThan(500);
    });
  });
});
