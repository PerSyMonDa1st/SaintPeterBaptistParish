import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { facilities, ministries } from "@/db/schema/base-lookup";
import { toTstzRange } from "@/db/schema/common";
import { facilityReservations } from "@/db/schema/facilities-registry";
import { writeAuditLog } from "@/lib/audit";
import { hasCapability, requireStaffUser } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import "@/lib/facilities/sync-applier";

const createReservationSchema = z.object({
  facilityId: z.string().uuid(),
  ministryId: z.string().uuid().nullable().optional(),
  requesterName: z.string().trim().min(2).max(160),
  requesterEmail: z.union([z.string().email(), z.literal(""), z.null()]).optional(),
  requesterPhone: z.string().trim().min(5).max(40),
  purpose: z.string().trim().min(3).max(500),
  startIso: z.string().datetime(),
  endIso: z.string().datetime(),
  approveImmediately: z.boolean().optional().default(false),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffUser(req);
    const canManage = hasCapability(user.role, "facilities:manage");
    const canRequestOwn = hasCapability(user.role, "facilities:request_own");
    if (!canManage && !canRequestOwn) {
      throw new HttpError(403, `Role ${user.role} lacks permission to create facility reservations`);
    }

    const body = createReservationSchema.parse(await req.json());
    if (new Date(body.endIso) <= new Date(body.startIso)) {
      throw new HttpError(400, "Reservation end time must be strictly after start time");
    }

    const db = getDb();
    const facRows = await db
      .select()
      .from(facilities)
      .where(and(eq(facilities.id, body.facilityId), eq(facilities.isActive, true)))
      .limit(1);
    if (!facRows[0]) {
      throw new HttpError(404, "Facility not found or inactive");
    }

    let ministryId: string | null = body.ministryId ?? null;
    let status: "PENDING_APPROVAL" | "APPROVED" = "PENDING_APPROVAL";
    let reviewedBy: string | null = null;

    if (!canManage) {
      if (!user.ministryId) {
        throw new HttpError(403, "Ministry Lead account is not assigned to a ministry");
      }
      ministryId = user.ministryId;
      status = "PENDING_APPROVAL";
      reviewedBy = null;
    } else if (body.approveImmediately) {
      status = "APPROVED";
      reviewedBy = user.id;
    }

    if (ministryId) {
      const minRows = await db
        .select({ id: ministries.id })
        .from(ministries)
        .where(and(eq(ministries.id, ministryId), eq(ministries.isActive, true)))
        .limit(1);
      if (!minRows[0]) {
        throw new HttpError(404, "Selected ministry not found or inactive");
      }
    }

    const requestedSlot = toTstzRange(body.startIso, body.endIso);
    const confirmedSlot = status === "APPROVED" ? requestedSlot : null;
    const id = uuidv7();
    const trackingCode = generateTrackingCode();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();
    const normalizedEmail = body.requesterEmail?.trim() ? body.requesterEmail.trim() : null;

    const row = {
      id,
      trackingCode,
      facilityId: body.facilityId,
      ministryId,
      requesterName: body.requesterName,
      requesterEmail: normalizedEmail,
      requesterPhone: body.requesterPhone,
      purpose: body.purpose,
      requestedSlot,
      confirmedSlot,
      status,
      officialReceiptId: null,
      reviewedBy,
      version: 1,
      originNode,
      updatedAt: now,
      createdAt: now,
    };

    await db.transaction(async (tx) => {
      await tx.insert(facilityReservations).values(row);
      await emitOutboxEvent(tx, {
        entityType: "facility_reservations",
        entityId: id,
        operation: "APPEND",
        originNode,
        payload: { ...row, updatedAt: now.toISOString(), createdAt: now.toISOString() },
      });
      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action:
          status === "APPROVED"
            ? "FACILITY_RESERVATION_WALKIN_APPROVED"
            : "FACILITY_RESERVATION_CREATED",
        entityType: "facility_reservations",
        entityId: id,
        afterState: {
          trackingCode,
          facilityId: body.facilityId,
          ministryId,
          status,
        },
        originNode,
      });
    });

    return jsonOk({ reservation: row }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
