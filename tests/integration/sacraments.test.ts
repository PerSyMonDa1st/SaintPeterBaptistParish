import { describe, expect, it } from "vitest";
import { staffUsers } from "@/db/schema/auth";
import { facilities } from "@/db/schema/base-lookup";
import { toTstzRange } from "@/db/schema/common";
import { sacramentalRegisters, sacramentalRequests } from "@/db/schema/sacraments";
import { hashPassword } from "@/lib/auth/password";
import { hasCapability } from "@/lib/auth/rbac";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import { issueSacramentalCertificate } from "@/lib/sacraments/service";
import { withTempDatabase } from "./helpers/temp-db";

const dbUrl = process.env.TEST_CLOUD_DATABASE_URL;

describe.skipIf(!dbUrl)("US3 Sacraments, GiST Double-Booking & Certificates Integration", () => {
  it("prevents overlapping venue/celebrant slots via PostgreSQL GiST exclusion and issues QR certificates", async () => {
    await withTempDatabase(dbUrl!, "sacraments", async ({ db }) => {
      const venueId = uuidv7();
      const priestId = uuidv7();
      await db.insert(facilities).values({
        id: venueId,
        name: `Test Chapel ${Date.now()}`,
        originNode: "local",
      });
      await db.insert(staffUsers).values({
        id: priestId,
        email: `priest-${Date.now()}@spbp.local`,
        fullName: "Fr. Jose",
        passwordHash: await hashPassword("priest123"),
        role: "PARISH_PRIEST",
        originNode: "local",
      });

      const slot = toTstzRange("2026-12-19T02:00:00.000Z", "2026-12-19T03:00:00.000Z");

      await db.insert(sacramentalRequests).values({
        id: uuidv7(),
        trackingCode: generateTrackingCode(),
        requestKind: "BOOKING",
        sacramentType: "BAPTISM",
        status: "APPROVED",
        applicantName: "Walk-In Parent",
        applicantPhone: "+639171111111",
        subjectDetails: { candidateName: "Baby One" },
        confirmedSlot: slot,
        venueId,
        celebrantId: priestId,
        originNode: "local",
      });

      // Overlapping confirmed slot on same venue must be rejected by GiST exclusion (23P01)
      await expect(
        db.insert(sacramentalRequests).values({
          id: uuidv7(),
          trackingCode: generateTrackingCode(),
          requestKind: "BOOKING",
          sacramentType: "BAPTISM",
          status: "APPROVED",
          applicantName: "Online Parent",
          applicantPhone: "+639172222222",
          subjectDetails: { candidateName: "Baby Two" },
          confirmedSlot: slot,
          venueId,
          celebrantId: priestId,
          originNode: "cloud",
        })
      ).rejects.toThrow();

      // Register & Certificate issuance
      const regId = uuidv7();
      await db.insert(sacramentalRegisters).values({
        id: regId,
        sacramentType: "BAPTISM",
        bookNumber: `B${Date.now().toString().slice(-4)}`,
        pageNumber: "1",
        lineNumber: "1",
        sacramentDate: "2026-12-19",
        subjectFullName: "Baby One",
        celebrantName: "Fr. Jose",
        canonicalData: {},
        recordedBy: priestId,
        originNode: "local",
      });

      const cert = await db.transaction((tx) =>
        issueSacramentalCertificate(tx, {
          registerId: regId,
          purpose: "Test Certificate",
          issuedBy: priestId,
          originNode: "local",
        })
      );
      expect(cert.certificateNumber).toMatch(/^CLOC-\d{4}-\d{6}$/);
      expect(hasCapability("TREASURER_FINANCE", "sacraments:confidential_docs")).toBe(false);
    });
  });
});
