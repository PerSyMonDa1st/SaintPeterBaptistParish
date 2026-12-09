import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { funds, pledges } from "@/db/schema/finance";
import { getEnv } from "@/lib/env";
import { MAX_CENTAVOS } from "@/lib/finance/centavos";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import { enqueueNotification } from "@/lib/notifications/enqueue";
import { emitOutboxEvent } from "@/lib/sync/outbox";

const pledgeSchema = z.object({
  fundId: z.string().uuid(),
  donorName: z.string().trim().min(1).max(160),
  donorEmail: z.string().email().nullable().optional(),
  donorPhone: z
    .string()
    .trim()
    .regex(/^09\d{9}$/, "Mobile number must start with 09 and have 11 digits")
    .nullable()
    .optional(),
  amountCentavos: z.number().int().min(100).max(MAX_CENTAVOS),
  frequency: z.enum(["WEEKLY", "MONTHLY", "QUARTERLY", "ANNUAL"]),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = pledgeSchema.parse(await req.json());
    const db = getDb();
    const env = getEnv();

    const fundRows = await db
      .select()
      .from(funds)
      .where(and(eq(funds.id, body.fundId), eq(funds.isActive, true), eq(funds.isPublicGivingEnabled, true)))
      .limit(1);
    if (!fundRows[0]) {
      throw new HttpError(404, "Selected fund not found or inactive");
    }

    const pledgeId = uuidv7();
    const trackingCode = generateTrackingCode();
    const now = new Date();
    const record = {
      id: pledgeId,
      trackingCode,
      parishionerId: null,
      donorName: body.donorName,
      donorEmail: body.donorEmail ?? null,
      donorPhone: body.donorPhone ?? null,
      fundId: body.fundId,
      amountCentavos: body.amountCentavos,
      frequency: body.frequency,
      status: "ACTIVE",
      startDate: body.startDate,
      endDate: body.endDate ?? null,
      originNode: env.NODE_ORIGIN,
      updatedAt: now,
      createdAt: now,
    };

    await db.transaction(async (tx) => {
      await tx.insert(pledges).values(record);
      await emitOutboxEvent(tx, {
        entityType: "pledges",
        entityId: pledgeId,
        operation: "APPEND",
        originNode: env.NODE_ORIGIN,
        payload: {
          ...record,
          updatedAt: now.toISOString(),
          createdAt: now.toISOString(),
        },
      });
      await enqueueNotification(tx, {
        recipient: body.donorEmail,
        templateName: "BOOKING_SUBMITTED",
        entityId: pledgeId,
        eventVersion: "v1",
        templateVars: {
          title: `Recurring Pledge (${body.frequency})`,
          trackingCode,
        },
        originNode: env.NODE_ORIGIN,
      });
    });

    return jsonOk({ pledgeId, trackingCode, status: "ACTIVE" }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
