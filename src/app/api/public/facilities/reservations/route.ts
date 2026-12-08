import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { facilities } from "@/db/schema/base-lookup";
import { toTstzRange } from "@/db/schema/common";
import { facilityReservations } from "@/db/schema/facilities-registry";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import { enqueueNotification } from "@/lib/notifications/enqueue";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import "@/lib/facilities/sync-applier";

const reservationSchema = z.object({
  facilityId: z.string().uuid(),
  requesterName: z.string().trim().min(2).max(160),
  requesterEmail: z.string().email().nullable().optional(),
  requesterPhone: z
    .string()
    .trim()
    .regex(/^09\d{9}$/, "Mobile number must start with 09 and have 11 digits"),
  purpose: z.string().trim().min(3).max(500),
  startIso: z.string().datetime(),
  endIso: z.string().datetime(),
});

export async function POST(req: NextRequest) {
  try {
    const body = reservationSchema.parse(await req.json());
    if (new Date(body.endIso) <= new Date(body.startIso)) {
      throw new HttpError(400, "End time must be after start time.");
    }
    const db = getDb();
    const env = getEnv();

    const facRows = await db
      .select()
      .from(facilities)
      .where(
        and(
          eq(facilities.id, body.facilityId),
          eq(facilities.isActive, true),
          eq(facilities.isPublicBookable, true)
        )
      )
      .limit(1);
    if (!facRows[0]) throw new HttpError(404, "Facility not found or inactive");

    const requestedSlot = toTstzRange(body.startIso, body.endIso);
    const id = uuidv7();
    const trackingCode = generateTrackingCode();
    const now = new Date();

    const row = {
      id,
      trackingCode,
      facilityId: body.facilityId,
      ministryId: null,
      requesterName: body.requesterName,
      requesterEmail: body.requesterEmail ?? null,
      requesterPhone: body.requesterPhone,
      purpose: body.purpose,
      requestedSlot,
      confirmedSlot: null,
      status: "PENDING_APPROVAL",
      officialReceiptId: null,
      reviewedBy: null,
      version: 1,
      originNode: env.NODE_ORIGIN,
      updatedAt: now,
      createdAt: now,
    };

    await db.transaction(async (tx) => {
      await tx.insert(facilityReservations).values(row);
      await emitOutboxEvent(tx, {
        entityType: "facility_reservations",
        entityId: id,
        operation: "APPEND",
        originNode: env.NODE_ORIGIN,
        payload: { ...row, updatedAt: now.toISOString(), createdAt: now.toISOString() },
      });
      await enqueueNotification(tx, {
        recipient: body.requesterEmail,
        templateName: "BOOKING_SUBMITTED",
        entityId: id,
        eventVersion: "v1",
        templateVars: {
          title: `${facRows[0].name} Reservation`,
          trackingCode,
        },
        originNode: env.NODE_ORIGIN,
      });
    });

    return jsonOk({ reservationId: id, trackingCode, status: "PENDING_APPROVAL" }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
