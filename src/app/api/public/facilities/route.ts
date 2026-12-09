import { and, asc, eq, gte } from "drizzle-orm";
import { getDb } from "@/db";
import { facilities } from "@/db/schema/base-lookup";
import { facilityReservations, parishEvents } from "@/db/schema/facilities-registry";
import { jsonError, jsonOk } from "@/lib/http";

export async function GET() {
  try {
    const db = getDb();
    const [facRows, eventRows, busySlots] = await Promise.all([
      db
        .select({
          id: facilities.id,
          name: facilities.name,
          capacity: facilities.capacity,
          suggestedFeeCentavos: facilities.suggestedFeeCentavos,
        })
        .from(facilities)
        .where(and(eq(facilities.isActive, true), eq(facilities.isPublicBookable, true)))
        .orderBy(asc(facilities.name)),
      db
        .select({
          id: parishEvents.id,
          title: parishEvents.title,
          description: parishEvents.description,
          startsAt: parishEvents.startsAt,
          endsAt: parishEvents.endsAt,
          facilityId: parishEvents.facilityId,
        })
        .from(parishEvents)
        .where(and(eq(parishEvents.isPublic, true), gte(parishEvents.endsAt, new Date())))
        .orderBy(asc(parishEvents.startsAt))
        .limit(50),
      db
        .select({
          facilityId: facilityReservations.facilityId,
          confirmedSlot: facilityReservations.confirmedSlot,
        })
        .from(facilityReservations)
        .innerJoin(facilities, eq(facilityReservations.facilityId, facilities.id))
        .where(
          and(
            eq(facilityReservations.status, "APPROVED"),
            eq(facilities.isActive, true),
            eq(facilities.isPublicBookable, true)
          )
        )
        .limit(100),
    ]);

    return jsonOk({ facilities: facRows, events: eventRows, busySlots });
  } catch (err) {
    return jsonError(err);
  }
}
