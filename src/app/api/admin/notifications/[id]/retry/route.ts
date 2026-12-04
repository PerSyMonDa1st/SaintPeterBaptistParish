import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { notificationOutbox } from "@/db/schema/documents-notifications";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { scheduleNotificationDispatch } from "@/lib/notifications/schedule";
import { isValidUuid } from "@/lib/time-slots";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "sync:trigger");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid notification ID.");
    }

    const updated = await getDb().transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(notificationOutbox)
        .where(eq(notificationOutbox.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) {
        throw new HttpError(404, "Notification record not found.");
      }
      if (existing.status === "SENT") {
        throw new HttpError(409, "Notification was already sent and cannot be retried.");
      }

      const [row] = await tx
        .update(notificationOutbox)
        .set({
          status: "PENDING",
          attemptCount: 0,
          claimedAt: null,
          lastError: null,
        })
        .where(eq(notificationOutbox.id, id))
        .returning();

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "NOTIFICATION_RETRIED",
        entityType: "notification_outbox",
        entityId: id,
        beforeState: {
          status: existing.status,
          attemptCount: existing.attemptCount,
          lastError: existing.lastError,
        },
        afterState: {
          status: "PENDING",
          attemptCount: 0,
        },
        originNode: getEnv().NODE_ORIGIN,
      });

      return row;
    });

    scheduleNotificationDispatch(5);

    return jsonOk({ notification: updated });
  } catch (err) {
    return jsonError(err);
  }
}
