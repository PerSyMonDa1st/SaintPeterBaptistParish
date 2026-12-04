import { NextRequest } from "next/server";
import { and, asc, desc, eq, getTableColumns, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { staffUsers } from "@/db/schema/auth";
import { facilities } from "@/db/schema/base-lookup";
import { toTstzRange } from "@/db/schema/common";
import { documentAttachments } from "@/db/schema/documents-notifications";
import { parishPriests } from "@/db/schema/priests";
import { sacramentalRequests } from "@/db/schema/sacraments";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { MAX_CENTAVOS } from "@/lib/finance/centavos";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import { formatStaffDisplayName } from "@/lib/staff-identity";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import "@/lib/sacraments/service";

const walkInSacramentSchema = z
  .object({
    requestKind: z.enum(["BOOKING", "CERTIFICATE_COPY"]).default("BOOKING"),
    sacramentType: z.enum(["BAPTISM", "MARRIAGE", "CONFIRMATION", "FUNERAL", "ANOINTING"]),
    applicantName: z.string().trim().min(2).max(160),
    applicantEmail: z.union([z.string().trim().email().max(255), z.literal(""), z.null()]).optional(),
    applicantPhone: z.string().trim().min(5).max(40),
    subjectDetails: z.record(z.unknown()),
    approveImmediately: z.boolean().optional().default(false),
    venueId: z.string().uuid().nullable().optional(),
    celebrantId: z.string().uuid().nullable().optional(),
    slotStartIso: z.string().datetime().nullable().optional(),
    slotEndIso: z.string().datetime().nullable().optional(),
    stipendCentavos: z.number().int().nonnegative().max(MAX_CENTAVOS).optional().default(0),
  })
  .superRefine((data, ctx) => {
    if (data.requestKind === "CERTIFICATE_COPY" && data.sacramentType === "ANOINTING") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sacramentType"],
        message:
          "Certificates are only issued for Baptism, Confirmation, Marriage, and Funeral registers.",
      });
    }
  });

export async function GET(req: NextRequest) {
  try {
    await requireStaffCapability(req, "sacraments:manage");
    const db = getDb();
    const [rows, attachments, venues, celebrantCandidates, linkedPriests] = await Promise.all([
      db
        .select({
          ...getTableColumns(sacramentalRequests),
          venueName: facilities.name,
          celebrantName: staffUsers.fullName,
          celebrantHonorific: staffUsers.honorific,
          celebrantRole: staffUsers.role,
        })
        .from(sacramentalRequests)
        .leftJoin(facilities, eq(sacramentalRequests.venueId, facilities.id))
        .leftJoin(staffUsers, eq(sacramentalRequests.celebrantId, staffUsers.id))
        .orderBy(desc(sacramentalRequests.createdAt))
        .limit(100),
      db
        .select({
          id: documentAttachments.id,
          ownerEntityId: documentAttachments.ownerEntityId,
          documentLabel: documentAttachments.documentLabel,
          originalFilename: documentAttachments.originalFilename,
          sensitivity: documentAttachments.sensitivity,
        })
        .from(documentAttachments)
        .where(eq(documentAttachments.ownerEntityType, "SACRAMENTAL_REQUEST")),
      db
        .select({
          id: facilities.id,
          name: facilities.name,
          capacity: facilities.capacity,
        })
        .from(facilities)
        .where(eq(facilities.isActive, true))
        .orderBy(asc(facilities.name)),
      db
        .select({
          id: staffUsers.id,
          fullName: staffUsers.fullName,
          honorific: staffUsers.honorific,
          titleLabel: staffUsers.titleLabel,
          role: staffUsers.role,
        })
        .from(staffUsers)
        .where(
          and(
            eq(staffUsers.isActive, true),
            inArray(staffUsers.role, ["PARISH_PRIEST", "SUPER_ADMIN"])
          )
        )
        .orderBy(asc(staffUsers.fullName)),
      db
        .select({ staffUserId: parishPriests.staffUserId })
        .from(parishPriests),
    ]);

    const linkedPriestStaffIds = new Set(
      linkedPriests.map((p) => p.staffUserId).filter((v): v is string => typeof v === "string")
    );
    const clergyCelebrants = celebrantCandidates.filter(
      (c) => c.role === "PARISH_PRIEST" || linkedPriestStaffIds.has(c.id)
    );
    const celebrants = clergyCelebrants.length > 0 ? clergyCelebrants : celebrantCandidates;

    const byReq = new Map<string, typeof attachments>();
    for (const a of attachments) {
      const list = byReq.get(a.ownerEntityId) ?? [];
      list.push(a);
      byReq.set(a.ownerEntityId, list);
    }

    return jsonOk({
      requests: rows.map((r) => ({
        ...r,
        celebrantName: r.celebrantName
          ? formatStaffDisplayName(r.celebrantName, r.celebrantHonorific, r.celebrantRole ?? undefined)
          : null,
        attachments: byReq.get(r.id) ?? [],
      })),
      venues,
      celebrants: celebrants.map((c) => ({
        ...c,
        fullName: formatStaffDisplayName(c.fullName, c.honorific, c.role),
      })),
    });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "sacraments:manage");
    const body = walkInSacramentSchema.parse(await req.json());
    const db = getDb();
    const id = uuidv7();
    const trackingCode = generateTrackingCode();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();
    const normalizedEmail = body.applicantEmail?.trim() ? body.applicantEmail.trim() : null;

    let slotRange: string | null = null;
    if (body.slotStartIso || body.slotEndIso) {
      if (!body.slotStartIso || !body.slotEndIso) {
        throw new HttpError(400, "Both slotStartIso and slotEndIso are required when providing a time slot");
      }
      if (new Date(body.slotEndIso) <= new Date(body.slotStartIso)) {
        throw new HttpError(400, "Slot end time must be strictly after start time");
      }
      slotRange = toTstzRange(body.slotStartIso, body.slotEndIso);
    }

    if (body.approveImmediately && body.requestKind === "BOOKING") {
      if (!slotRange) {
        throw new HttpError(400, "Confirmed slot start and end times are required to approve immediately");
      }
      if (!body.venueId && !body.celebrantId) {
        throw new HttpError(400, "Assign at least a venue or a celebrant before approving a booking");
      }
    }

    if (body.venueId) {
      const fac = await db
        .select({ id: facilities.id })
        .from(facilities)
        .where(and(eq(facilities.id, body.venueId), eq(facilities.isActive, true)))
        .limit(1);
      if (!fac[0]) throw new HttpError(404, "Selected venue facility not found or inactive");
    }
    if (body.celebrantId) {
      const cel = await db
        .select({ id: staffUsers.id })
        .from(staffUsers)
        .where(and(eq(staffUsers.id, body.celebrantId), eq(staffUsers.isActive, true)))
        .limit(1);
      if (!cel[0]) throw new HttpError(404, "Selected celebrant not found or inactive");
    }

    const status = body.approveImmediately ? "APPROVED" : "PENDING_APPROVAL";
    const confirmedSlot = body.approveImmediately ? slotRange : null;

    const row = {
      id,
      trackingCode,
      requestKind: body.requestKind,
      sacramentType: body.sacramentType,
      status,
      applicantName: body.applicantName,
      applicantEmail: normalizedEmail,
      applicantPhone: body.applicantPhone,
      subjectDetails: body.subjectDetails,
      preferredSlot: slotRange,
      confirmedSlot,
      venueId: body.venueId ?? null,
      celebrantId: body.celebrantId ?? null,
      stipendCentavos: body.stipendCentavos,
      officialReceiptId: null,
      staffNotes: null,
      publicStatusNote: status === "APPROVED" ? "Confirmed at parish office." : "Pending approval.",
      reviewedBy: status === "APPROVED" ? user.id : null,
      reviewedAt: status === "APPROVED" ? now : null,
      version: 1,
      originNode,
      updatedAt: now,
      createdAt: now,
    };

    await db.transaction(async (tx) => {
      await tx.insert(sacramentalRequests).values(row);
      await emitOutboxEvent(tx, {
        entityType: "sacramental_requests",
        entityId: id,
        operation: "APPEND",
        originNode,
        payload: {
          ...row,
          reviewedAt: row.reviewedAt?.toISOString() ?? null,
          updatedAt: now.toISOString(),
          createdAt: now.toISOString(),
        },
      });
      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: status === "APPROVED" ? "SACRAMENT_WALKIN_APPROVED" : "SACRAMENT_CREATED",
        entityType: "sacramental_requests",
        entityId: id,
        afterState: { status, sacramentType: body.sacramentType, trackingCode },
        originNode,
      });
    });

    return jsonOk({ request: row }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
