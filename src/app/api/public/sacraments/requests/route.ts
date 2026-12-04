import { NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { toTstzRange } from "@/db/schema/common";
import { sacramentalRequests } from "@/db/schema/sacraments";
import { getEnv } from "@/lib/env";
import { jsonError, jsonOk } from "@/lib/http";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import { enqueueNotification } from "@/lib/notifications/enqueue";
import { validateAndStoreAttachment } from "@/lib/storage/attachments";
import { emitOutboxEvent } from "@/lib/sync/outbox";

const reqSchema = z
  .object({
    requestKind: z.enum(["BOOKING", "CERTIFICATE_COPY"]).default("BOOKING"),
    sacramentType: z.enum(["BAPTISM", "MARRIAGE", "CONFIRMATION", "FUNERAL", "ANOINTING"]),
    applicantName: z.string().trim().min(2).max(160),
    applicantEmail: z.string().email().nullable().optional(),
    applicantPhone: z
      .string()
      .trim()
      .regex(/^09\d{9}$/, "Mobile number must start with 09 and have 11 digits"),
    subjectDetails: z.record(z.unknown()),
    preferredStartIso: z.string().datetime().nullable().optional(),
    preferredEndIso: z.string().datetime().nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.requestKind === "CERTIFICATE_COPY") {
      if (data.sacramentType === "ANOINTING") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["sacramentType"],
          message:
            "Certificates are only issued for Baptism, Confirmation, Marriage, and Funeral registers.",
        });
      }
      const purpose = data.subjectDetails?.purpose;
      if (typeof purpose !== "string" || purpose.trim().length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["purpose"],
          message: "Certificate purpose is required (at least 3 characters).",
        });
      }
    }
  });

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const rawDetails = String(formData.get("subjectDetails") ?? "{}");
    const parsed = reqSchema.parse({
      requestKind: formData.get("requestKind") || "BOOKING",
      sacramentType: formData.get("sacramentType"),
      applicantName: formData.get("applicantName"),
      applicantEmail: formData.get("applicantEmail") || null,
      applicantPhone: formData.get("applicantPhone"),
      subjectDetails: JSON.parse(rawDetails) as Record<string, unknown>,
      preferredStartIso: formData.get("preferredStartIso") || null,
      preferredEndIso: formData.get("preferredEndIso") || null,
    });

    const preferredSlot =
      parsed.preferredStartIso && parsed.preferredEndIso
        ? toTstzRange(parsed.preferredStartIso, parsed.preferredEndIso)
        : null;

    const requestId = uuidv7();
    const trackingCode = generateTrackingCode();
    const env = getEnv();
    const now = new Date();

    const files = formData.getAll("documents").filter((f): f is File => f instanceof File && f.size > 0);
    const labels = formData.getAll("documentLabels").map((v) => String(v));

    await getDb().transaction(async (tx) => {
      // Cloud/public submissions MUST always enter as PENDING_APPROVAL with confirmedSlot = null
      const row = {
        id: requestId,
        trackingCode,
        requestKind: parsed.requestKind,
        sacramentType: parsed.sacramentType,
        status: "PENDING_APPROVAL",
        applicantName: parsed.applicantName,
        applicantEmail: parsed.applicantEmail ?? null,
        applicantPhone: parsed.applicantPhone,
        subjectDetails: parsed.subjectDetails,
        preferredSlot,
        confirmedSlot: null,
        venueId: null,
        celebrantId: null,
        stipendCentavos: 0,
        officialReceiptId: null,
        staffNotes: null,
        publicStatusNote: "Submitted and awaiting parish office verification.",
        reviewedBy: null,
        reviewedAt: null,
        version: 1,
        originNode: env.NODE_ORIGIN,
        updatedAt: now,
        createdAt: now,
      };

      await tx.insert(sacramentalRequests).values(row);

      await emitOutboxEvent(tx, {
        entityType: "sacramental_requests",
        entityId: requestId,
        operation: "APPEND",
        originNode: env.NODE_ORIGIN,
        payload: {
          ...row,
          updatedAt: now.toISOString(),
          createdAt: now.toISOString(),
        },
      });

      for (let i = 0; i < files.length; i++) {
        await validateAndStoreAttachment(tx, {
          ownerEntityType: "SACRAMENTAL_REQUEST",
          ownerEntityId: requestId,
          documentLabel: (labels[i] || "SACRAMENT_REQUIREMENT").slice(0, 80),
          sensitivity: "CONFIDENTIAL",
          file: files[i],
          originNode: env.NODE_ORIGIN,
        });
      }

      await enqueueNotification(tx, {
        recipient: parsed.applicantEmail,
        templateName: "BOOKING_SUBMITTED",
        entityId: requestId,
        eventVersion: "v1",
        templateVars: {
          title: `${parsed.sacramentType} ${parsed.requestKind === "BOOKING" ? "Booking" : "Certificate Request"}`,
          trackingCode,
        },
        originNode: env.NODE_ORIGIN,
      });
    });

    return jsonOk({ requestId, trackingCode, status: "PENDING_APPROVAL" }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
