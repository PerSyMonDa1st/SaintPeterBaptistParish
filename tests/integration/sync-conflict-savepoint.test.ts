import { eq, inArray } from "drizzle-orm";
import { describe, it, expect } from "vitest";
import { getDb, getPool } from "@/db";
import { facilityReservations } from "@/db/schema/facilities-registry";
import { sacramentalRequests } from "@/db/schema/sacraments";
import { syncConflicts, syncInboxApplied } from "@/db/schema/sync";
import { uuidv7 } from "@/lib/ids";
import { applyRemoteSyncEvent } from "@/lib/sync/applier";
import "@/lib/sacraments/service";
import "@/lib/facilities/sync-applier";

const PARISH_HALL_ID = "01900000-0000-7000-8000-000000000012";

describe("GiST Sync Conflict Savepoint Isolation (prevents PG 25P02 aborted transaction)", () => {
  it("handles overlapping sacramental_requests sync event without aborting outer tx", async () => {
    const db = getDb();
    const localReqId = uuidv7();
    const remoteReqId = uuidv7();
    const eventId = uuidv7();
    const slot = "[2029-03-10T02:00:00.000Z,2029-03-10T03:00:00.000Z)";

    try {
      await db.insert(sacramentalRequests).values({
        id: localReqId,
        trackingCode: `SYNC-SAC-L-${localReqId.slice(0, 8)}`,
        requestKind: "BOOKING",
        sacramentType: "BAPTISM",
        status: "APPROVED",
        applicantName: "Local Confirmed Applicant",
        applicantPhone: "+639171112222",
        subjectDetails: { candidateName: "Local Baby" },
        preferredSlot: slot,
        confirmedSlot: slot,
        venueId: PARISH_HALL_ID,
        stipendCentavos: 0,
        version: 1,
        originNode: "cloud",
      });

      const txResult = await db.transaction(async (tx) => {
        const res = await applyRemoteSyncEvent(tx, {
          seqId: 900001,
          eventId,
          originNode: "local",
          entityType: "sacramental_requests",
          entityId: remoteReqId,
          operation: "APPEND",
          schemaVersion: 1,
          createdAt: new Date().toISOString(),
          payload: {
            id: remoteReqId,
            trackingCode: `SYNC-SAC-R-${remoteReqId.slice(0, 8)}`,
            requestKind: "BOOKING",
            sacramentType: "BAPTISM",
            status: "APPROVED",
            applicantName: "Remote Colliding Applicant",
            applicantPhone: "+639173334444",
            subjectDetails: { candidateName: "Remote Baby" },
            preferredSlot: slot,
            confirmedSlot: slot,
            venueId: PARISH_HALL_ID,
            stipendCentavos: 0,
            version: 1,
          },
        });

        // Prove the outer transaction is NOT aborted (25P02) by issuing another query inside tx.
        const saved = await tx
          .select()
          .from(sacramentalRequests)
          .where(eq(sacramentalRequests.id, remoteReqId))
          .limit(1);

        return { res, saved: saved[0] };
      });

      expect(txResult.res.status).toBe("APPLIED");
      expect(txResult.res.conflict).toBe(true);
      expect(txResult.saved?.status).toBe("PENDING_APPROVAL");
      expect(txResult.saved?.confirmedSlot).toBeNull();

      const conflicts = await db
        .select()
        .from(syncConflicts)
        .where(eq(syncConflicts.entityId, remoteReqId));
      expect(conflicts).toHaveLength(1);
      expect(conflicts[0].resolutionRule).toBe("LOCAL_SLOT_LOCK_WINS");
    } finally {
      await db.delete(syncConflicts).where(eq(syncConflicts.entityId, remoteReqId));
      await db.delete(syncInboxApplied).where(eq(syncInboxApplied.eventId, eventId));
      await db
        .delete(sacramentalRequests)
        .where(inArray(sacramentalRequests.id, [localReqId, remoteReqId]));
    }
  });

  it("handles overlapping facility_reservations sync event without aborting outer tx", async () => {
    const db = getDb();
    const localResId = uuidv7();
    const remoteResId = uuidv7();
    const eventId = uuidv7();
    const slot = "[2029-04-12T01:00:00.000Z,2029-04-12T03:00:00.000Z)";

    try {
      await db.insert(facilityReservations).values({
        id: localResId,
        trackingCode: `SYNC-FAC-L-${localResId.slice(0, 8)}`,
        facilityId: PARISH_HALL_ID,
        requesterName: "Local Confirmed Hall",
        requesterPhone: "+639171112222",
        purpose: "Local confirmed gathering",
        requestedSlot: slot,
        confirmedSlot: slot,
        status: "APPROVED",
        version: 1,
        originNode: "cloud",
      });

      const txResult = await db.transaction(async (tx) => {
        const res = await applyRemoteSyncEvent(tx, {
          seqId: 900002,
          eventId,
          originNode: "local",
          entityType: "facility_reservations",
          entityId: remoteResId,
          operation: "APPEND",
          schemaVersion: 1,
          createdAt: new Date().toISOString(),
          payload: {
            id: remoteResId,
            trackingCode: `SYNC-FAC-R-${remoteResId.slice(0, 8)}`,
            facilityId: PARISH_HALL_ID,
            requesterName: "Remote Colliding Hall",
            requesterPhone: "+639175556666",
            purpose: "Colliding remote event",
            requestedSlot: slot,
            confirmedSlot: slot,
            status: "APPROVED",
            version: 1,
          },
        });

        const saved = await tx
          .select()
          .from(facilityReservations)
          .where(eq(facilityReservations.id, remoteResId))
          .limit(1);

        return { res, saved: saved[0] };
      });

      expect(txResult.res.status).toBe("APPLIED");
      expect(txResult.res.conflict).toBe(true);
      expect(txResult.saved?.status).toBe("PENDING_APPROVAL");
      expect(txResult.saved?.confirmedSlot).toBeNull();

      const conflicts = await db
        .select()
        .from(syncConflicts)
        .where(eq(syncConflicts.entityId, remoteResId));
      expect(conflicts).toHaveLength(1);
      expect(conflicts[0].resolutionRule).toBe("LOCAL_SLOT_LOCK_WINS");
    } finally {
      await db.delete(syncConflicts).where(eq(syncConflicts.entityId, remoteResId));
      await db.delete(syncInboxApplied).where(eq(syncInboxApplied.eventId, eventId));
      await db
        .delete(facilityReservations)
        .where(inArray(facilityReservations.id, [localResId, remoteResId]));
      await getPool().end();
    }
  });
});
