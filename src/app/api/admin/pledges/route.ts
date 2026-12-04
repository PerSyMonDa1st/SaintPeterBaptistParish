import { NextRequest } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { funds, pledges } from "@/db/schema/finance";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { MAX_CENTAVOS } from "@/lib/finance/centavos";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import { enqueueNotification } from "@/lib/notifications/enqueue";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidCalendarDate } from "@/lib/time-slots";

const createPledgeSchema = z.object({
  fundId: z.string().uuid(),
  donorName: z.string().trim().min(1).max(160),
  donorEmail: z.string().trim().email().max(255).nullable().optional(),
  donorPhone: z.string().trim().max(40).nullable().optional(),
  amountCentavos: z.number().int().positive().max(MAX_CENTAVOS),
  frequency: z.enum(["WEEKLY", "MONTHLY", "QUARTERLY", "ANNUAL"]),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(isValidCalendarDate, "Invalid calendar date"),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(isValidCalendarDate, "Invalid calendar date")
    .nullable()
    .optional(),
  status: z.enum(["ACTIVE", "PAUSED"]).optional().default("ACTIVE"),
});

export async function GET(req: NextRequest) {
  try {
    await requireStaffCapability(req, "giving:read");
    const rows = await getDb()
      .select({
        id: pledges.id,
        trackingCode: pledges.trackingCode,
        parishionerId: pledges.parishionerId,
        donorName: pledges.donorName,
        donorEmail: pledges.donorEmail,
        donorPhone: pledges.donorPhone,
        fundId: pledges.fundId,
        fundCode: funds.code,
        fundName: funds.name,
        amountCentavos: pledges.amountCentavos,
        frequency: pledges.frequency,
        status: pledges.status,
        startDate: pledges.startDate,
        endDate: pledges.endDate,
        originNode: pledges.originNode,
        updatedAt: pledges.updatedAt,
        createdAt: pledges.createdAt,
      })
      .from(pledges)
      .leftJoin(funds, eq(pledges.fundId, funds.id))
      .orderBy(desc(pledges.createdAt))
      .limit(100);
    return jsonOk({ pledges: rows });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "giving:walkin");
    const body = createPledgeSchema.parse(await req.json());
    if (body.endDate && body.endDate < body.startDate) {
      throw new HttpError(400, "End date cannot be earlier than start date");
    }

    const db = getDb();
    const originNode = getEnv().NODE_ORIGIN;
    const fundRows = await db
      .select()
      .from(funds)
      .where(and(eq(funds.id, body.fundId), eq(funds.isActive, true)))
      .limit(1);
    const fund = fundRows[0];
    if (!fund) throw new HttpError(404, "Selected fund not found or inactive");

    const pledgeId = uuidv7();
    const trackingCode = generateTrackingCode();
    const now = new Date();

    const row = {
      id: pledgeId,
      trackingCode,
      parishionerId: null,
      donorName: body.donorName,
      donorEmail: body.donorEmail ?? null,
      donorPhone: body.donorPhone ?? null,
      fundId: body.fundId,
      amountCentavos: body.amountCentavos,
      frequency: body.frequency,
      status: body.status,
      startDate: body.startDate,
      endDate: body.endDate ?? null,
      originNode,
      updatedAt: now,
      createdAt: now,
    };

    await db.transaction(async (tx) => {
      await tx.insert(pledges).values(row);
      await emitOutboxEvent(tx, {
        entityType: "pledges",
        entityId: pledgeId,
        operation: "APPEND",
        originNode,
        payload: {
          ...row,
          updatedAt: now.toISOString(),
          createdAt: now.toISOString(),
        },
      });
      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "PLEDGE_CREATED",
        entityType: "pledges",
        entityId: pledgeId,
        afterState: {
          trackingCode,
          donorName: row.donorName,
          amountCentavos: row.amountCentavos,
          frequency: row.frequency,
          status: row.status,
        },
        originNode,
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
        originNode,
      });
    });

    return jsonOk(
      {
        pledge: {
          ...row,
          fundCode: fund.code,
          fundName: fund.name,
        },
      },
      201
    );
  } catch (err) {
    return jsonError(err);
  }
}
