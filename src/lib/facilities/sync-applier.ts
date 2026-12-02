import { eq } from "drizzle-orm";
import {
  facilityReservations,
  families,
  ministryMemberships,
  parishEvents,
  parishioners,
} from "@/db/schema/facilities-registry";
import { extractPgCode } from "@/lib/http";
import { recordSyncConflict, registerSyncEntityApplier, resolveStatusPrecedence } from "@/lib/sync/applier";

registerSyncEntityApplier(async (tx, event) => {
  const p = event.payload;
  switch (event.entityType) {
    case "facility_reservations": {
      const id = String(p.id ?? event.entityId);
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
              updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
              createdAt: p.createdAt ? new Date(String(p.createdAt)) : new Date(),
            });
          });
          return { conflict: false };
        } catch (err) {
          if (extractPgCode(err) === "23P01") {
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
              { note: "Existing confirmed facility slot kept" },
              p,
              "LOCAL_SLOT_LOCK_WINS"
            );
            return { conflict: true };
          }
          throw err;
        }
      }

      const nextStatus = resolveStatusPrecedence(
        existing[0].status,
        String(p.status ?? existing[0].status)
      );
      const nextConfirmedSlot =
        nextStatus === "CANCELLED" || nextStatus === "DECLINED"
          ? null
          : ((p.confirmedSlot as string | null) ?? existing[0].confirmedSlot);

      try {
        await tx.transaction(async (sp) => {
          await sp
            .update(facilityReservations)
            .set({
              status: nextStatus,
              confirmedSlot: nextConfirmedSlot,
              version: Math.max(existing[0].version, Number(p.version ?? 1)),
              updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
            })
            .where(eq(facilityReservations.id, id));
        });
        return { conflict: false };
      } catch (err) {
        if (extractPgCode(err) === "23P01") {
          await tx
            .update(facilityReservations)
            .set({
              version: Math.max(existing[0].version, Number(p.version ?? 1)),
              updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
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
      await tx
        .insert(parishEvents)
        .values({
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
          updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
        })
        .onConflictDoUpdate({
          target: parishEvents.id,
          set: {
            title: String(p.title),
            description: String(p.description),
            startsAt: new Date(String(p.startsAt)),
            endsAt: new Date(String(p.endsAt)),
            facilityId: (p.facilityId as string | null) ?? null,
            ministryId: (p.ministryId as string | null) ?? null,
            isPublic: Boolean(p.isPublic ?? true),
            updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
          },
        });
      return { conflict: false };
    }

    case "families": {
      const id = String(p.id ?? event.entityId);
      await tx
        .insert(families)
        .values({
          id,
          familyName: String(p.familyName),
          address: (p.address as string | null) ?? null,
          barangayZone: (p.barangayZone as string | null) ?? null,
          primaryPhone: (p.primaryPhone as string | null) ?? null,
          primaryEmail: (p.primaryEmail as string | null) ?? null,
          notes: (p.notes as string | null) ?? null,
          originNode: event.originNode,
          updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
          createdAt: p.createdAt ? new Date(String(p.createdAt)) : new Date(),
        })
        .onConflictDoUpdate({
          target: families.id,
          set: {
            familyName: String(p.familyName),
            address: (p.address as string | null) ?? null,
            barangayZone: (p.barangayZone as string | null) ?? null,
            primaryPhone: (p.primaryPhone as string | null) ?? null,
            primaryEmail: (p.primaryEmail as string | null) ?? null,
            notes: (p.notes as string | null) ?? null,
            updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
          },
        });
      return { conflict: false };
    }

    case "parishioners": {
      const id = String(p.id ?? event.entityId);
      await tx
        .insert(parishioners)
        .values({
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
          updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
          createdAt: p.createdAt ? new Date(String(p.createdAt)) : new Date(),
        })
        .onConflictDoUpdate({
          target: parishioners.id,
          set: {
            familyId: (p.familyId as string | null) ?? null,
            firstName: String(p.firstName),
            middleName: (p.middleName as string | null) ?? null,
            lastName: String(p.lastName),
            birthDate: (p.birthDate as string | null) ?? null,
            email: (p.email as string | null) ?? null,
            phone: (p.phone as string | null) ?? null,
            householdRole: (p.householdRole as string | null) ?? null,
            isActive: Boolean(p.isActive ?? true),
            updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
          },
        });
      return { conflict: false };
    }

    case "ministry_memberships": {
      const id = String(p.id ?? event.entityId);
      await tx
        .insert(ministryMemberships)
        .values({
          id,
          ministryId: String(p.ministryId),
          parishionerId: String(p.parishionerId),
          roleTitle: (p.roleTitle as string | null) ?? null,
          joinedDate: (p.joinedDate as string | null) ?? null,
          status: String(p.status ?? "ACTIVE"),
          originNode: event.originNode,
          updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
        })
        .onConflictDoUpdate({
          target: ministryMemberships.id,
          set: {
            roleTitle: (p.roleTitle as string | null) ?? null,
            joinedDate: (p.joinedDate as string | null) ?? null,
            status: String(p.status ?? "ACTIVE"),
            updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
          },
        });
      return { conflict: false };
    }

    default:
      return null;
  }
});
