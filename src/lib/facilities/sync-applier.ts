import { eq, sql } from "drizzle-orm";
import {
  facilityReservations,
  families,
  ministryMemberships,
  parishEvents,
  parishioners,
} from "@/db/schema/facilities-registry";
import { extractPgCode } from "@/lib/http";
import {
  applyTombstoneDelete,
  recordSyncConflict,
  registerSyncEntityApplier,
  resolveMutableLww,
  resolveStatusPrecedence,
} from "@/lib/sync/applier";
import { resolveBookingSlotSide } from "@/lib/sync/conflicts";

registerSyncEntityApplier(async (tx, event) => {
  const p = event.payload;
  const remoteUpdatedAt = p.updatedAt ? new Date(String(p.updatedAt)) : new Date();
  switch (event.entityType) {
    case "facility_reservations": {
      const id = String(p.id ?? event.entityId);
      if (p._deleted === true) {
        await applyTombstoneDelete(
          tx,
          async (sp) => {
            await sp.delete(facilityReservations).where(eq(facilityReservations.id, id));
          },
          async () => {
            await tx
              .update(facilityReservations)
              .set({ status: "CANCELLED", confirmedSlot: null, updatedAt: remoteUpdatedAt })
              .where(eq(facilityReservations.id, id));
          }
        );
        return { conflict: false };
      }

      const existing = await tx
        .select()
        .from(facilityReservations)
        .where(eq(facilityReservations.id, id))
        .limit(1);

      if (!existing[0]) {
        try {
          // Nested savepoint prevents a 23P01 GiST exclusion error from aborting the outer sync tx (25P02).
          await tx.transaction(async (sp) => {
            await sp.insert(facilityReservations).values({
              id,
              trackingCode: String(p.trackingCode),
              facilityId: String(p.facilityId),
              ministryId: (p.ministryId as string | null) ?? null,
              requesterName: String(p.requesterName),
              requesterEmail: (p.requesterEmail as string | null) ?? null,
              requesterPhone: String(p.requesterPhone),
              purpose: String(p.purpose),
              requestedSlot: String(p.requestedSlot),
              confirmedSlot: (p.confirmedSlot as string | null) ?? null,
              status: String(p.status),
              officialReceiptId: (p.officialReceiptId as string | null) ?? null,
              reviewedBy: (p.reviewedBy as string | null) ?? null,
              version: Number(p.version ?? 1),
              originNode: event.originNode,
              updatedAt: remoteUpdatedAt,
              createdAt: p.createdAt ? new Date(String(p.createdAt)) : new Date(),
            });
          });
          return { conflict: false };
        } catch (err) {
          if (extractPgCode(err) === "23P01") {
            const collidingRows = p.confirmedSlot
              ? await tx.execute(
                  sql`SELECT id, tracking_code, confirmed_slot FROM facility_reservations WHERE facility_id = ${String(p.facilityId)} AND status = 'APPROVED' AND confirmed_slot && ${String(p.confirmedSlot)}::tstzrange LIMIT 1`
                )
              : null;
            const colliding = collidingRows?.rows[0] as Record<string, unknown> | undefined;

            await tx.insert(facilityReservations).values({
              id,
              trackingCode: String(p.trackingCode),
              facilityId: String(p.facilityId),
              ministryId: (p.ministryId as string | null) ?? null,
              requesterName: String(p.requesterName),
              requesterEmail: (p.requesterEmail as string | null) ?? null,
              requesterPhone: String(p.requesterPhone),
              purpose: String(p.purpose),
              requestedSlot: String(p.requestedSlot),
              confirmedSlot: null,
              status: "PENDING_APPROVAL",
              version: Number(p.version ?? 1),
              originNode: event.originNode,
            });
            await recordSyncConflict(
              tx,
              "facility_reservations",
              id,
              {
                note: "Existing confirmed facility slot kept",
                ...(colliding
                  ? {
                      collidingReservationId: colliding.id,
                      collidingTrackingCode: colliding.tracking_code,
                      collidingSlot: colliding.confirmed_slot,
                    }
                  : {}),
              },
              p,
              "LOCAL_SLOT_LOCK_WINS"
            );
            return { conflict: true };
          }
          throw err;
        }
      }

      if (existing[0].status === "COMPLETED") {
        return { conflict: false };
      }
      const remoteStatus = String(p.status ?? existing[0].status);
      const nextStatus = resolveStatusPrecedence(existing[0].status, remoteStatus, {
        localUpdatedAt: existing[0].updatedAt,
        remoteUpdatedAt,
      });
      const lwwWinner = resolveMutableLww(
        {
          version: existing[0].version,
          updatedAt: existing[0].updatedAt,
          originNode: existing[0].originNode,
        },
        {
          version: Number(p.version ?? 1),
          updatedAt: remoteUpdatedAt,
          originNode: event.originNode,
        }
      );
      const slotSide = resolveBookingSlotSide({
        localStatus: existing[0].status,
        remoteStatus,
        nextStatus,
        lwwWinner,
      });
      const nextConfirmedSlot =
        slotSide === "clear"
          ? null
          : slotSide === "remote" && p.confirmedSlot !== undefined
            ? ["APPROVED", "COMPLETED"].includes(nextStatus) &&
              p.confirmedSlot == null &&
              existing[0].confirmedSlot != null
              ? existing[0].confirmedSlot
              : ((p.confirmedSlot as string | null) ?? null)
            : existing[0].confirmedSlot;

      try {
        await tx.transaction(async (sp) => {
          await sp
            .update(facilityReservations)
            .set({
              status: nextStatus,
              confirmedSlot: nextConfirmedSlot,
              ...(lwwWinner === "remote"
                ? {
                    requestedSlot: p.requestedSlot
                      ? String(p.requestedSlot)
                      : existing[0].requestedSlot,
                    purpose: p.purpose ? String(p.purpose) : existing[0].purpose,
                    reviewedBy:
                      p.reviewedBy !== undefined
                        ? ((p.reviewedBy as string | null) ?? null)
                        : existing[0].reviewedBy,
                  }
                : {}),
              version: Math.max(existing[0].version, Number(p.version ?? 1)),
              updatedAt:
                lwwWinner === "remote" ? remoteUpdatedAt : existing[0].updatedAt,
            })
            .where(eq(facilityReservations.id, id));
        });
        return { conflict: false };
      } catch (err) {
        if (extractPgCode(err) === "23P01") {
          const collidingRows = nextConfirmedSlot
            ? await tx.execute(
                sql`SELECT id, tracking_code, confirmed_slot FROM facility_reservations WHERE facility_id = ${existing[0].facilityId} AND id <> ${id} AND status = 'APPROVED' AND confirmed_slot && ${nextConfirmedSlot}::tstzrange LIMIT 1`
              )
            : null;
          const colliding = collidingRows?.rows[0] as Record<string, unknown> | undefined;

          await tx
            .update(facilityReservations)
            .set({
              version: Math.max(existing[0].version, Number(p.version ?? 1)),
              updatedAt: remoteUpdatedAt,
            })
            .where(eq(facilityReservations.id, id));
          await recordSyncConflict(
            tx,
            "facility_reservations",
            id,
            {
              status: existing[0].status,
              confirmedSlot: existing[0].confirmedSlot,
              facilityId: existing[0].facilityId,
              ...(colliding
                ? {
                    collidingReservationId: colliding.id,
                    collidingTrackingCode: colliding.tracking_code,
                    collidingSlot: colliding.confirmed_slot,
                  }
                : {}),
            },
            p,
            "LOCAL_SLOT_LOCK_WINS"
          );
          return { conflict: true };
        }
        throw err;
      }
    }

    case "parish_events": {
      const id = String(p.id ?? event.entityId);
      if (p._deleted === true) {
        await applyTombstoneDelete(tx, async (sp) => {
          await sp.delete(parishEvents).where(eq(parishEvents.id, id));
        });
        return { conflict: false };
      }
      const existing = await tx.select().from(parishEvents).where(eq(parishEvents.id, id)).limit(1);
      if (!existing[0]) {
        await tx.insert(parishEvents).values({
          id,
          title: String(p.title),
          description: String(p.description),
          startsAt: new Date(String(p.startsAt)),
          endsAt: new Date(String(p.endsAt)),
          facilityId: (p.facilityId as string | null) ?? null,
          ministryId: (p.ministryId as string | null) ?? null,
          isPublic: Boolean(p.isPublic ?? true),
          publishedBy: String(p.publishedBy),
          originNode: event.originNode,
          updatedAt: remoteUpdatedAt,
        });
      } else {
        const winner = resolveMutableLww(
          { version: 1, updatedAt: existing[0].updatedAt, originNode: existing[0].originNode },
          { version: 1, updatedAt: remoteUpdatedAt, originNode: event.originNode }
        );
        if (winner === "remote") {
          await tx
            .update(parishEvents)
            .set({
              title: String(p.title),
              description: String(p.description),
              startsAt: new Date(String(p.startsAt)),
              endsAt: new Date(String(p.endsAt)),
              facilityId: (p.facilityId as string | null) ?? null,
              ministryId: (p.ministryId as string | null) ?? null,
              isPublic: Boolean(p.isPublic ?? true),
              originNode: event.originNode,
              updatedAt: remoteUpdatedAt,
            })
            .where(eq(parishEvents.id, id));
        }
      }
      return { conflict: false };
    }

    case "families": {
      const id = String(p.id ?? event.entityId);
      if (p._deleted === true) {
        await applyTombstoneDelete(tx, async (sp) => {
          await sp.delete(families).where(eq(families.id, id));
        });
        return { conflict: false };
      }
      const existing = await tx.select().from(families).where(eq(families.id, id)).limit(1);
      if (!existing[0]) {
        await tx.insert(families).values({
          id,
          familyName: String(p.familyName),
          address: (p.address as string | null) ?? null,
          barangayZone: (p.barangayZone as string | null) ?? null,
          primaryPhone: (p.primaryPhone as string | null) ?? null,
          primaryEmail: (p.primaryEmail as string | null) ?? null,
          notes: (p.notes as string | null) ?? null,
          originNode: event.originNode,
          updatedAt: remoteUpdatedAt,
          createdAt: p.createdAt ? new Date(String(p.createdAt)) : new Date(),
        });
      } else {
        const winner = resolveMutableLww(
          { version: 1, updatedAt: existing[0].updatedAt, originNode: existing[0].originNode },
          { version: 1, updatedAt: remoteUpdatedAt, originNode: event.originNode }
        );
        if (winner === "remote") {
          await tx
            .update(families)
            .set({
              familyName: String(p.familyName),
              address: (p.address as string | null) ?? null,
              barangayZone: (p.barangayZone as string | null) ?? null,
              primaryPhone: (p.primaryPhone as string | null) ?? null,
              primaryEmail: (p.primaryEmail as string | null) ?? null,
              notes: (p.notes as string | null) ?? null,
              originNode: event.originNode,
              updatedAt: remoteUpdatedAt,
            })
            .where(eq(families.id, id));
        }
      }
      return { conflict: false };
    }

    case "parishioners": {
      const id = String(p.id ?? event.entityId);
      if (p._deleted === true) {
        await applyTombstoneDelete(
          tx,
          async (sp) => {
            await sp.delete(parishioners).where(eq(parishioners.id, id));
          },
          async () => {
            await tx
              .update(parishioners)
              .set({ isActive: false, updatedAt: remoteUpdatedAt })
              .where(eq(parishioners.id, id));
          }
        );
        return { conflict: false };
      }
      const existing = await tx.select().from(parishioners).where(eq(parishioners.id, id)).limit(1);
      if (!existing[0]) {
        await tx.insert(parishioners).values({
          id,
          familyId: (p.familyId as string | null) ?? null,
          firstName: String(p.firstName),
          middleName: (p.middleName as string | null) ?? null,
          lastName: String(p.lastName),
          birthDate: (p.birthDate as string | null) ?? null,
          email: (p.email as string | null) ?? null,
          phone: (p.phone as string | null) ?? null,
          householdRole: (p.householdRole as string | null) ?? null,
          isActive: Boolean(p.isActive ?? true),
          originNode: event.originNode,
          updatedAt: remoteUpdatedAt,
          createdAt: p.createdAt ? new Date(String(p.createdAt)) : new Date(),
        });
      } else {
        const winner = resolveMutableLww(
          { version: 1, updatedAt: existing[0].updatedAt, originNode: existing[0].originNode },
          { version: 1, updatedAt: remoteUpdatedAt, originNode: event.originNode }
        );
        if (winner === "remote") {
          await tx
            .update(parishioners)
            .set({
              familyId: (p.familyId as string | null) ?? null,
              firstName: String(p.firstName),
              middleName: (p.middleName as string | null) ?? null,
              lastName: String(p.lastName),
              birthDate: (p.birthDate as string | null) ?? null,
              email: (p.email as string | null) ?? null,
              phone: (p.phone as string | null) ?? null,
              householdRole: (p.householdRole as string | null) ?? null,
              isActive: Boolean(p.isActive ?? true),
              originNode: event.originNode,
              updatedAt: remoteUpdatedAt,
            })
            .where(eq(parishioners.id, id));
        }
      }
      return { conflict: false };
    }

    case "ministry_memberships": {
      const id = String(p.id ?? event.entityId);
      if (p._deleted === true) {
        await applyTombstoneDelete(
          tx,
          async (sp) => {
            await sp.delete(ministryMemberships).where(eq(ministryMemberships.id, id));
          },
          async () => {
            await tx
              .update(ministryMemberships)
              .set({ status: "INACTIVE", updatedAt: remoteUpdatedAt })
              .where(eq(ministryMemberships.id, id));
          }
        );
        return { conflict: false };
      }
      const existing = await tx
        .select()
        .from(ministryMemberships)
        .where(eq(ministryMemberships.id, id))
        .limit(1);
      if (!existing[0]) {
        await tx.insert(ministryMemberships).values({
          id,
          ministryId: String(p.ministryId),
          parishionerId: String(p.parishionerId),
          roleTitle: (p.roleTitle as string | null) ?? null,
          joinedDate: (p.joinedDate as string | null) ?? null,
          status: String(p.status ?? "ACTIVE"),
          originNode: event.originNode,
          updatedAt: remoteUpdatedAt,
        });
      } else {
        const winner = resolveMutableLww(
          { version: 1, updatedAt: existing[0].updatedAt, originNode: existing[0].originNode },
          { version: 1, updatedAt: remoteUpdatedAt, originNode: event.originNode }
        );
        if (winner === "remote") {
          await tx
            .update(ministryMemberships)
            .set({
              roleTitle: (p.roleTitle as string | null) ?? null,
              joinedDate: (p.joinedDate as string | null) ?? null,
              status: String(p.status ?? "ACTIVE"),
              originNode: event.originNode,
              updatedAt: remoteUpdatedAt,
            })
            .where(eq(ministryMemberships.id, id));
        }
      }
      return { conflict: false };
    }

    default:
      return null;
  }
});
