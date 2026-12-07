import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { massIntentions, massSchedules } from "@/db/schema/masses";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { MAX_CENTAVOS } from "@/lib/finance/centavos";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import { createWalkInMassStipendReceipt } from "@/lib/payments/settlement";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidCalendarDate, isValidClockTime } from "@/lib/time-slots";
import "@/lib/masses/sync-applier";

const walkInIntentionSchema = z.object({
  massScheduleId: z.string().uuid().nullable().optional(),
  targetMassDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(isValidCalendarDate, "Invalid calendar date"),
  targetMassTime: z
    .string()
    .regex(/^\d{2}:\d{2}(:\d{2})?$/)
    .refine(isValidClockTime, "Invalid clock time"),
  intentionType: z.enum(["THANKSGIVING", "SOUL", "PETITION", "HEALING", "BIRTHDAY", "ANNIVERSARY"]),
  offeredFor: z.string().trim().min(2).max(500),
  requestedByName: z.string().trim().min(2).max(160),
  requestedByEmail: z.union([z.string().trim().email().max(255), z.literal(""), z.null()]).optional(),
  stipendCentavos: z.number().int().nonnegative().max(MAX_CENTAVOS).optional().default(0),
  confirmImmediately: z.boolean().optional().default(false),
  issueCashReceipt: z.boolean().optional().default(false),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "masses:manage");
    const body = walkInIntentionSchema.parse(await req.json());
    const db = getDb();

    if (body.massScheduleId) {
      const sched = await db
        .select({ id: massSchedules.id })
        .from(massSchedules)
        .where(eq(massSchedules.id, body.massScheduleId))
        .limit(1);
      if (!sched[0]) throw new HttpError(404, "Selected Mass schedule not found");
    }

    const id = uuidv7();
    const trackingCode = generateTrackingCode();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();
    const status = body.confirmImmediately ? "CONFIRMED" : "PENDING_APPROVAL";
    const normalizedTime =
      body.targetMassTime.length === 5 ? `${body.targetMassTime}:00` : body.targetMassTime;
    const normalizedEmail = body.requestedByEmail?.trim() ? body.requestedByEmail.trim() : null;

    const shouldIssueReceipt = body.issueCashReceipt && body.stipendCentavos > 0;
    const donationId = shouldIssueReceipt ? uuidv7() : null;

    const row = {
      id,
      trackingCode,
      massScheduleId: body.massScheduleId ?? null,
      targetMassDate: body.targetMassDate,
      targetMassTime: normalizedTime,
      intentionType: body.intentionType,
      offeredFor: body.offeredFor,
      requestedByName: body.requestedByName,
      requestedByEmail: normalizedEmail,
      stipendCentavos: body.stipendCentavos,
      paymentStatus: shouldIssueReceipt ? "PAID" : "NOT_REQUIRED",
      donationId,
      status,
      approvedBy: body.confirmImmediately ? user.id : null,
      originNode,
      updatedAt: now,
      createdAt: now,
    };

    const receiptInfo = await db.transaction(async (tx) => {
      let issued: { id: string; orNumber: string } | null = null;
      if (shouldIssueReceipt && donationId) {
        const created = await createWalkInMassStipendReceipt(tx, {
          donationId,
          trackingCode: generateTrackingCode("STIP"),
          donorName: body.requestedByName,
          donorEmail: normalizedEmail,
          amountCentavos: body.stipendCentavos,
          staffUserId: user.id,
          originNode,
          now,
        });
        issued = { id: created.receipt.id, orNumber: created.receipt.orNumber };
      }

      await tx.insert(massIntentions).values(row);
      await emitOutboxEvent(tx, {
        entityType: "mass_intentions",
        entityId: id,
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
        action: body.confirmImmediately
          ? "MASS_INTENTION_WALKIN_CONFIRMED"
          : "MASS_INTENTION_CREATED",
        entityType: "mass_intentions",
        entityId: id,
        afterState: {
          trackingCode,
          status,
          targetMassDate: body.targetMassDate,
          intentionType: body.intentionType,
          ...(issued ? { orNumber: issued.orNumber } : {}),
        },
        originNode,
      });

      return issued;
    });

    return jsonOk(
      {
        intention: {
          ...row,
          receiptId: receiptInfo?.id ?? null,
          orNumber: receiptInfo?.orNumber ?? null,
        },
      },
      201
    );
  } catch (err) {
    return jsonError(err);
  }
}
