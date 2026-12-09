import { eq, sql } from "drizzle-orm";
import type { DbTx } from "@/db";
import type { NodeOrigin } from "@/db/schema/common";
import {
  sacramentalCertificates,
  sacramentalRegisters,
  sacramentalRequests,
} from "@/db/schema/sacraments";
import { getEnv } from "@/lib/env";
import { allocateDocumentNumber } from "@/lib/finance/receipts";
import { extractPgCode } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import {
  applyTombstoneDelete,
  recordSyncConflict,
  registerSyncEntityApplier,
  resolveMutableLww,
  resolveStatusPrecedence,
} from "@/lib/sync/applier";
import { resolveBookingSlotSide } from "@/lib/sync/conflicts";
import { createVerificationToken } from "@/lib/verify-token";

export async function issueSacramentalCertificate(
  tx: DbTx,
  input: {
    registerId: string;
    purpose: string;
    issuedBy: string;
    originNode?: NodeOrigin;
  }
) {
  const id = uuidv7();
  const originNode = input.originNode ?? getEnv().NODE_ORIGIN;
  const issuedAt = new Date();
  const certificateNumber = await allocateDocumentNumber(tx, "CERT", originNode, issuedAt);
  const verificationToken = createVerificationToken("CERT", id);

  const row = {
    id,
    certificateNumber,
    verificationToken,
    registerId: input.registerId,
    purpose: input.purpose,
    issuedBy: input.issuedBy,
    issuedAt,
    status: "VALID",
    revokedBy: null,
    revokedReason: null,
    revokedAt: null,
    originNode,
  };

  await tx.insert(sacramentalCertificates).values(row);

  await emitOutboxEvent(tx, {
    entityType: "sacramental_certificates",
    entityId: id,
    operation: "APPEND",
    originNode,
    payload: { ...row, issuedAt: issuedAt.toISOString() },
  });

  return row;
}

registerSyncEntityApplier(async (tx, event) => {
  const p = event.payload;
  switch (event.entityType) {
    case "sacramental_requests": {
      const id = String(p.id ?? event.entityId);
      const remoteUpdatedAt = p.updatedAt ? new Date(String(p.updatedAt)) : new Date();
      if (p._deleted === true) {
        await applyTombstoneDelete(
          tx,
          async (sp) => {
            await sp.delete(sacramentalRequests).where(eq(sacramentalRequests.id, id));
          },
          async () => {
            await tx
              .update(sacramentalRequests)
              .set({ status: "CANCELLED", confirmedSlot: null, updatedAt: remoteUpdatedAt })
              .where(eq(sacramentalRequests.id, id));
          }
        );
        return { conflict: false };
      }

      const existing = await tx
        .select()
        .from(sacramentalRequests)
        .where(eq(sacramentalRequests.id, id))
        .limit(1);

      if (!existing[0]) {
        try {
          // Nested savepoint prevents a 23P01 GiST exclusion error from aborting the outer sync tx (25P02).
          await tx.transaction(async (sp) => {
            await sp.insert(sacramentalRequests).values({
              id,
              trackingCode: String(p.trackingCode),
              requestKind: String(p.requestKind),
              sacramentType: String(p.sacramentType),
              status: String(p.status),
              applicantName: String(p.applicantName),
              applicantEmail: (p.applicantEmail as string | null) ?? null,
              applicantPhone: String(p.applicantPhone),
              subjectDetails: (p.subjectDetails as Record<string, unknown>) ?? {},
              preferredSlot: (p.preferredSlot as string | null) ?? null,
              confirmedSlot: (p.confirmedSlot as string | null) ?? null,
              venueId: (p.venueId as string | null) ?? null,
              celebrantId: (p.celebrantId as string | null) ?? null,
              stipendCentavos: Number(p.stipendCentavos ?? 0),
              officialReceiptId: (p.officialReceiptId as string | null) ?? null,
              staffNotes: (p.staffNotes as string | null) ?? null,
              publicStatusNote: (p.publicStatusNote as string | null) ?? null,
              reviewedBy: (p.reviewedBy as string | null) ?? null,
              reviewedAt: p.reviewedAt ? new Date(String(p.reviewedAt)) : null,
              version: Number(p.version ?? 1),
              originNode: event.originNode,
              updatedAt: remoteUpdatedAt,
              createdAt: p.createdAt ? new Date(String(p.createdAt)) : new Date(),
            });
          });
          return { conflict: false };
        } catch (err) {
          if (extractPgCode(err) === "23P01") {
            const paramVenueId = (p.venueId as string | null) ?? null;
            const paramCelebrantId = (p.celebrantId as string | null) ?? null;
            const collidingRows = p.confirmedSlot
              ? await tx.execute(
                  sql`SELECT id, tracking_code, confirmed_slot, venue_id, celebrant_id FROM sacramental_requests WHERE status = 'APPROVED' AND confirmed_slot && ${String(p.confirmedSlot)}::tstzrange AND ((${paramVenueId}::uuid IS NOT NULL AND venue_id = ${paramVenueId}::uuid) OR (${paramCelebrantId}::uuid IS NOT NULL AND celebrant_id = ${paramCelebrantId}::uuid)) LIMIT 1`
                )
              : null;
            const colliding = collidingRows?.rows[0] as Record<string, unknown> | undefined;

            // Local slot lock wins: store colliding remote request as PENDING_APPROVAL and alert staff
            await tx.insert(sacramentalRequests).values({
              id,
              trackingCode: String(p.trackingCode),
              requestKind: String(p.requestKind),
              sacramentType: String(p.sacramentType),
              status: "PENDING_APPROVAL",
              applicantName: String(p.applicantName),
              applicantEmail: (p.applicantEmail as string | null) ?? null,
              applicantPhone: String(p.applicantPhone),
              subjectDetails: (p.subjectDetails as Record<string, unknown>) ?? {},
              preferredSlot: (p.preferredSlot as string | null) ?? null,
              confirmedSlot: null,
              venueId: (p.venueId as string | null) ?? null,
              celebrantId: (p.celebrantId as string | null) ?? null,
              stipendCentavos: Number(p.stipendCentavos ?? 0),
              publicStatusNote: "Requested slot conflicts with an existing booking; rescheduling required.",
              version: Number(p.version ?? 1),
              originNode: event.originNode,
            });
            await recordSyncConflict(
              tx,
              "sacramental_requests",
              id,
              {
                note: "Existing confirmed slot kept",
                ...(colliding
                  ? {
                      collidingRequestId: colliding.id,
                      collidingTrackingCode: colliding.tracking_code,
                      collidingSlot: colliding.confirmed_slot,
                    }
                  : {}),
              },
              p,
              "LOCAL_SLOT_LOCK_WINS"
            );
            return { conflict: true };
          }
          throw err;
        }
      }

      if (existing[0].status === "COMPLETED") {
        return { conflict: false };
      }
      const remoteStatus = String(p.status ?? existing[0].status);
      const nextStatus = resolveStatusPrecedence(existing[0].status, remoteStatus, {
        localUpdatedAt: existing[0].updatedAt,
        remoteUpdatedAt,
      });
      const lwwWinner = resolveMutableLww(
        {
          version: existing[0].version,
          updatedAt: existing[0].updatedAt,
          originNode: existing[0].originNode,
        },
        {
          version: Number(p.version ?? 1),
          updatedAt: remoteUpdatedAt,
          originNode: event.originNode,
        }
      );
      const slotSide = resolveBookingSlotSide({
        localStatus: existing[0].status,
        remoteStatus,
        nextStatus,
        lwwWinner,
      });
      const nextVenueId =
        slotSide === "remote" && p.venueId !== undefined
          ? ((p.venueId as string | null) ?? null)
          : existing[0].venueId;
      const nextCelebrantId =
        slotSide === "remote" && p.celebrantId !== undefined
          ? ((p.celebrantId as string | null) ?? null)
          : existing[0].celebrantId;
      const nextConfirmedSlot =
        slotSide === "clear"
          ? null
          : slotSide === "remote" && p.confirmedSlot !== undefined
            ? ["APPROVED", "COMPLETED"].includes(nextStatus) &&
              p.confirmedSlot == null &&
              existing[0].confirmedSlot != null
              ? existing[0].confirmedSlot
              : ((p.confirmedSlot as string | null) ?? null)
            : existing[0].confirmedSlot;

      try {
        await tx.transaction(async (sp) => {
          await sp
            .update(sacramentalRequests)
            .set({
              status: nextStatus,
              venueId: nextVenueId,
              celebrantId: nextCelebrantId,
              confirmedSlot: nextConfirmedSlot,
              publicStatusNote:
                lwwWinner === "remote" && p.publicStatusNote !== undefined
                  ? ((p.publicStatusNote as string | null) ?? null)
                  : existing[0].publicStatusNote,
              staffNotes:
                lwwWinner === "remote" && p.staffNotes !== undefined
                  ? ((p.staffNotes as string | null) ?? null)
                  : existing[0].staffNotes,
              version: Math.max(existing[0].version, Number(p.version ?? 1)),
              updatedAt:
                lwwWinner === "remote" ? remoteUpdatedAt : existing[0].updatedAt,
            })
            .where(eq(sacramentalRequests.id, id));
        });
        return { conflict: false };
      } catch (err) {
        if (extractPgCode(err) === "23P01") {
          const collidingRows = nextConfirmedSlot
            ? await tx.execute(
                sql`SELECT id, tracking_code, confirmed_slot FROM sacramental_requests WHERE id <> ${id}::uuid AND status = 'APPROVED' AND confirmed_slot && ${nextConfirmedSlot}::tstzrange AND ((${nextVenueId}::uuid IS NOT NULL AND venue_id = ${nextVenueId}::uuid) OR (${nextCelebrantId}::uuid IS NOT NULL AND celebrant_id = ${nextCelebrantId}::uuid)) LIMIT 1`
              )
            : null;
          const colliding = collidingRows?.rows[0] as Record<string, unknown> | undefined;

          await tx
            .update(sacramentalRequests)
            .set({
              version: Math.max(existing[0].version, Number(p.version ?? 1)),
              updatedAt: remoteUpdatedAt,
            })
            .where(eq(sacramentalRequests.id, id));
          await recordSyncConflict(
            tx,
            "sacramental_requests",
            id,
            {
              status: existing[0].status,
              confirmedSlot: existing[0].confirmedSlot,
              venueId: existing[0].venueId,
              celebrantId: existing[0].celebrantId,
              ...(colliding
                ? {
                    collidingRequestId: colliding.id,
                    collidingTrackingCode: colliding.tracking_code,
                    collidingSlot: colliding.confirmed_slot,
                  }
                : {}),
            },
            p,
            "LOCAL_SLOT_LOCK_WINS"
          );
          return { conflict: true };
        }
        throw err;
      }
    }

    case "sacramental_registers": {
      const id = String(p.id ?? event.entityId);
      if (p._deleted === true) {
        await applyTombstoneDelete(tx, async (sp) => {
          await sp.delete(sacramentalRegisters).where(eq(sacramentalRegisters.id, id));
        });
        return { conflict: false };
      }

      try {
        await tx.transaction(async (sp) => {
          await sp
            .insert(sacramentalRegisters)
            .values({
              id,
              sacramentType: String(p.sacramentType),
              bookNumber: String(p.bookNumber),
              pageNumber: String(p.pageNumber),
              lineNumber: String(p.lineNumber),
              sacramentDate: String(p.sacramentDate),
              subjectFullName: String(p.subjectFullName),
              secondaryFullName: (p.secondaryFullName as string | null) ?? null,
              celebrantName: String(p.celebrantName),
              canonicalData: (p.canonicalData as Record<string, unknown>) ?? {},
              requestId: (p.requestId as string | null) ?? null,
              parishionerId: (p.parishionerId as string | null) ?? null,
              recordedBy: String(p.recordedBy),
              originNode: event.originNode,
              createdAt: p.createdAt ? new Date(String(p.createdAt)) : new Date(),
            })
            .onConflictDoUpdate({
              target: sacramentalRegisters.id,
              set: {
                sacramentType: String(p.sacramentType),
                bookNumber: String(p.bookNumber),
                pageNumber: String(p.pageNumber),
                lineNumber: String(p.lineNumber),
                sacramentDate: String(p.sacramentDate),
                subjectFullName: String(p.subjectFullName),
                secondaryFullName: (p.secondaryFullName as string | null) ?? null,
                celebrantName: String(p.celebrantName),
                canonicalData: (p.canonicalData as Record<string, unknown>) ?? {},
              },
            });
        });
        return { conflict: false };
      } catch (err) {
        if (extractPgCode(err) === "23505") {
          await recordSyncConflict(
            tx,
            "sacramental_registers",
            id,
            {
              sacramentType: String(p.sacramentType),
              bookNumber: String(p.bookNumber),
              pageNumber: String(p.pageNumber),
              lineNumber: String(p.lineNumber),
              note: "Canonical book/page/line entry already exists locally",
            },
            p,
            "REGISTER_SLOT_COLLISION"
          );
          return { conflict: true };
        }
        throw err;
      }
    }

    case "sacramental_certificates": {
      const id = String(p.id ?? event.entityId);
      const existing = await tx
        .select()
        .from(sacramentalCertificates)
        .where(eq(sacramentalCertificates.id, id))
        .limit(1);
      const remoteStatus = String(p.status ?? "VALID");
      if (!existing[0]) {
        await tx.insert(sacramentalCertificates).values({
          id,
          certificateNumber: String(p.certificateNumber),
          verificationToken: String(p.verificationToken),
          registerId: String(p.registerId),
          purpose: String(p.purpose),
          issuedBy: String(p.issuedBy),
          issuedAt: p.issuedAt ? new Date(String(p.issuedAt)) : new Date(),
          status: remoteStatus,
          revokedBy: (p.revokedBy as string | null) ?? null,
          revokedReason: (p.revokedReason as string | null) ?? null,
          revokedAt: p.revokedAt ? new Date(String(p.revokedAt)) : null,
          originNode: event.originNode,
        });
      } else {
        const nextStatus = resolveStatusPrecedence(existing[0].status, remoteStatus);
        await tx
          .update(sacramentalCertificates)
          .set({
            status: nextStatus,
            revokedBy:
              nextStatus === "REVOKED"
                ? ((p.revokedBy as string | null) ?? existing[0].revokedBy)
                : existing[0].revokedBy,
            revokedReason:
              nextStatus === "REVOKED"
                ? ((p.revokedReason as string | null) ?? existing[0].revokedReason)
                : existing[0].revokedReason,
            revokedAt:
              nextStatus === "REVOKED"
                ? (p.revokedAt ? new Date(String(p.revokedAt)) : existing[0].revokedAt)
                : existing[0].revokedAt,
          })
          .where(eq(sacramentalCertificates.id, id));
      }
      return { conflict: false };
    }

    default:
      return null;
  }
});
