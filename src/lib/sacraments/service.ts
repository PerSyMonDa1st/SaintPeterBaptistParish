import { eq } from "drizzle-orm";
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
import { recordSyncConflict, registerSyncEntityApplier, resolveStatusPrecedence } from "@/lib/sync/applier";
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
              updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
              createdAt: p.createdAt ? new Date(String(p.createdAt)) : new Date(),
            });
          });
          return { conflict: false };
        } catch (err) {
          if (extractPgCode(err) === "23P01") {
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
              { note: "Existing confirmed slot kept" },
              p,
              "LOCAL_SLOT_LOCK_WINS"
            );
            return { conflict: true };
          }
          throw err;
        }
      }

      const nextStatus = resolveStatusPrecedence(
        existing[0].status,
        String(p.status ?? existing[0].status)
      );
      const nextVenueId =
        p.venueId !== undefined ? ((p.venueId as string | null) ?? null) : existing[0].venueId;
      const nextCelebrantId =
        p.celebrantId !== undefined
          ? ((p.celebrantId as string | null) ?? null)
          : existing[0].celebrantId;
      const nextConfirmedSlot =
        nextStatus === "CANCELLED" || nextStatus === "DECLINED"
          ? null
          : ((p.confirmedSlot as string | null) ?? existing[0].confirmedSlot);

      try {
        await tx.transaction(async (sp) => {
          await sp
            .update(sacramentalRequests)
            .set({
              status: nextStatus,
              venueId: nextVenueId,
              celebrantId: nextCelebrantId,
              confirmedSlot: nextConfirmedSlot,
              publicStatusNote: (p.publicStatusNote as string | null) ?? existing[0].publicStatusNote,
              staffNotes: (p.staffNotes as string | null) ?? existing[0].staffNotes,
              version: Math.max(existing[0].version, Number(p.version ?? 1)),
              updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
            })
            .where(eq(sacramentalRequests.id, id));
        });
        return { conflict: false };
      } catch (err) {
        if (extractPgCode(err) === "23P01") {
          await tx
            .update(sacramentalRequests)
            .set({
              version: Math.max(existing[0].version, Number(p.version ?? 1)),
              updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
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
      await tx
        .insert(sacramentalRegisters)
        .values({
          id: String(p.id ?? event.entityId),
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
      return { conflict: false };
    }

    case "sacramental_certificates": {
      const id = String(p.id ?? event.entityId);
      await tx
        .insert(sacramentalCertificates)
        .values({
          id,
          certificateNumber: String(p.certificateNumber),
          verificationToken: String(p.verificationToken),
          registerId: String(p.registerId),
          purpose: String(p.purpose),
          issuedBy: String(p.issuedBy),
          issuedAt: p.issuedAt ? new Date(String(p.issuedAt)) : new Date(),
          status: String(p.status ?? "VALID"),
          revokedBy: (p.revokedBy as string | null) ?? null,
          revokedReason: (p.revokedReason as string | null) ?? null,
          revokedAt: p.revokedAt ? new Date(String(p.revokedAt)) : null,
          originNode: event.originNode,
        })
        .onConflictDoUpdate({
          target: sacramentalCertificates.id,
          set: {
            status: String(p.status ?? "VALID"),
            revokedBy: (p.revokedBy as string | null) ?? null,
            revokedReason: (p.revokedReason as string | null) ?? null,
            revokedAt: p.revokedAt ? new Date(String(p.revokedAt)) : null,
          },
        });
      return { conflict: false };
    }

    default:
      return null;
  }
});
