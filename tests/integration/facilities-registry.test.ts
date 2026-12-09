import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { facilities, ministries } from "@/db/schema/base-lookup";
import { toTstzRange } from "@/db/schema/common";
import { facilityReservations, ministryMemberships, parishioners } from "@/db/schema/facilities-registry";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import { withTempDatabase } from "./helpers/temp-db";

const dbUrl = process.env.TEST_CLOUD_DATABASE_URL;

describe.skipIf(!dbUrl)("US5 Facilities & Parishioner/Ministry Registry Integration", () => {
  it("prevents overlapping approved facility reservations and enforces unique ministry memberships", async () => {
    await withTempDatabase(dbUrl!, "facilities", async ({ db }) => {
      const facilityId = uuidv7();
      const ministryId = uuidv7();
      const parishionerId = uuidv7();

      await db.insert(facilities).values({
        id: facilityId,
        name: `Hall-${Date.now()}`,
        originNode: "local",
      });
      await db.insert(ministries).values({
        id: ministryId,
        name: `Choir-${Date.now()}`,
        category: "LITURGICAL",
        originNode: "local",
      });
      await db.insert(parishioners).values({
        id: parishionerId,
        firstName: "Pedro",
        lastName: "Calungsod",
        originNode: "local",
      });

      const slot = toTstzRange("2026-12-20T06:00:00.000Z", "2026-12-20T08:00:00.000Z");
      await db.insert(facilityReservations).values({
        id: uuidv7(),
        trackingCode: generateTrackingCode(),
        facilityId,
        requesterName: "Youth Group",
        requesterPhone: "+639171234567",
        purpose: "Practice",
        requestedSlot: slot,
        confirmedSlot: slot,
        status: "APPROVED",
        originNode: "local",
      });

      await expect(
        db.insert(facilityReservations).values({
          id: uuidv7(),
          trackingCode: generateTrackingCode(),
          facilityId,
          requesterName: "Another Group",
          requesterPhone: "+639179999999",
          purpose: "Overlap",
          requestedSlot: slot,
          confirmedSlot: slot,
          status: "APPROVED",
          originNode: "cloud",
        })
      ).rejects.toThrow();

      await db.insert(ministryMemberships).values({
        id: uuidv7(),
        ministryId,
        parishionerId,
        roleTitle: "Member",
        originNode: "local",
      });

      await expect(
        db.insert(ministryMemberships).values({
          id: uuidv7(),
          ministryId,
          parishionerId,
          roleTitle: "Duplicate",
          originNode: "local",
        })
      ).rejects.toThrow();

      // Public busy-slots query joined with facilities must exclude non-public facilities
      const privateFacId = uuidv7();
      await db.insert(facilities).values({
        id: privateFacId,
        name: `Rectory-${Date.now()}`,
        isPublicBookable: false,
        originNode: "local",
      });
      await db.insert(facilityReservations).values({
        id: uuidv7(),
        trackingCode: generateTrackingCode(),
        facilityId: privateFacId,
        requesterName: "Internal Staff",
        requesterPhone: "+639171112222",
        purpose: "Private Meeting",
        requestedSlot: slot,
        confirmedSlot: slot,
        status: "APPROVED",
        originNode: "local",
      });
      const publicBusy = await db
        .select({ facilityId: facilityReservations.facilityId })
        .from(facilityReservations)
        .innerJoin(facilities, eq(facilityReservations.facilityId, facilities.id))
        .where(
          and(
            eq(facilityReservations.status, "APPROVED"),
            eq(facilities.isActive, true),
            eq(facilities.isPublicBookable, true)
          )
        );
      expect(publicBusy.some((r) => r.facilityId === facilityId)).toBe(true);
      expect(publicBusy.some((r) => r.facilityId === privateFacId)).toBe(false);
    });
  });
});
