import { and, eq, sql } from "drizzle-orm";
import type { DbTx } from "@/db";
import { auditLogs, staffSessions, staffUsers } from "@/db/schema/auth";
import { facilities, ministries } from "@/db/schema/base-lookup";
import { blogPosts } from "@/db/schema/blogs";
import { parishPriests, type ClergyRole, type PriestAssignmentStatus } from "@/db/schema/priests";
import type { NodeOrigin } from "@/db/schema/common";
import { documentAttachments, notificationOutbox } from "@/db/schema/documents-notifications";
import {
  donations,
  funds,
  ledgerEntries,
  massOffertoryCounts,
  officialReceipts,
  pledges,
  receiptVoids,
} from "@/db/schema/finance";
import { syncConflicts, syncInboxApplied, syncTombstones } from "@/db/schema/sync";
import { extractPgCode, HttpError } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import { resolveMutableLww, resolveStatusPrecedence } from "./conflicts";
import { SYNC_SCHEMA_VERSION } from "./hmac";

const NOTIF_STATUS_RANK: Record<string, number> = {
  PENDING: 1,
  SENDING: 2,
  SENT: 3,
  FAILED_PERMANENT: 3,
};

/** Executes a hard tombstone DELETE inside a nested savepoint, falling back cleanly on 23503 FK links. */
export async function applyTombstoneDelete(
  tx: DbTx,
  deleteFn: (sp: DbTx) => Promise<void>,
  fallbackSoftFn?: () => Promise<void>
): Promise<void> {
  try {
    await tx.transaction(async (sp) => {
      await deleteFn(sp);
    });
  } catch (err) {
    if (extractPgCode(err) === "23503") {
      if (fallbackSoftFn) {
        await fallbackSoftFn();
      }
      return;
    }
    throw err;
  }
}

export interface SyncEventEnvelope {
  seqId: number;
  eventId: string;
  originNode: NodeOrigin;
  entityType: string;
  entityId: string;
  operation: "UPSERT" | "APPEND" | "STATE_TRANSITION";
  schemaVersion: number;
  payload: Record<string, unknown>;
  createdAt: string;
}

export type ExtraEntityApplier = (
  tx: DbTx,
  event: SyncEventEnvelope
) => Promise<{ conflict?: boolean } | null>;

const extraAppliers: ExtraEntityApplier[] = [];

export function registerSyncEntityApplier(fn: ExtraEntityApplier): void {
  extraAppliers.push(fn);
}

function asDate(v: unknown, fallback = new Date()): Date {
  if (typeof v === "string" || v instanceof Date) {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return fallback;
}

function asNullableDate(v: unknown): Date | null {
  if (v === null || v === undefined || v === "") return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function recordSyncConflict(
  tx: DbTx,
  entityType: string,
  entityId: string,
  localSnapshot: Record<string, unknown>,
  remoteSnapshot: Record<string, unknown>,
  resolutionRule: string
): Promise<void> {
  await tx.insert(syncConflicts).values({
    id: uuidv7(),
    entityType,
    entityId,
    localSnapshot,
    remoteSnapshot,
    resolutionRule,
  });
}

export function computeDonationSyncUpdate(
  existing: {
    status: string;
    amountCentavos: number;
    externalPaymentRef: string | null;
    verifiedBy: string | null;
    verifiedAt: Date | null;
    paidAt: Date | null;
    notes: string | null;
    originNode: NodeOrigin;
    updatedAt: Date;
  },
  incoming: {
    status?: unknown;
    amountCentavos?: unknown;
    externalPaymentRef?: unknown;
    verifiedBy?: unknown;
    verifiedAt?: unknown;
    paidAt?: unknown;
    notes?: unknown;
    originNode: NodeOrigin;
    updatedAt: Date;
  }
): null | {
  status: string;
  amountCentavos: number;
  externalPaymentRef: string | null;
  verifiedBy: string | null;
  verifiedAt: Date | null;
  paidAt: Date | null;
  notes: string | null;
  updatedAt: Date;
} {
  const incomingStatus = String(incoming.status ?? existing.status);
  const nextStatus = resolveStatusPrecedence(existing.status, incomingStatus, {
    localUpdatedAt: existing.updatedAt,
    remoteUpdatedAt: incoming.updatedAt,
  });
  const statusAdvanced = nextStatus !== existing.status;
  const sameStatusRemoteWins =
    incomingStatus === existing.status &&
    resolveMutableLww(
      { version: 1, updatedAt: existing.updatedAt, originNode: existing.originNode },
      { version: 1, updatedAt: incoming.updatedAt, originNode: incoming.originNode }
    ) === "remote";

  if (!statusAdvanced && !sameStatusRemoteWins) {
    return null;
  }

  const nextUpdatedAt =
    incoming.updatedAt > existing.updatedAt ? incoming.updatedAt : existing.updatedAt;

  if (incomingStatus === "VOIDED" || incomingStatus === "REFUNDED") {
    return {
      status: nextStatus,
      amountCentavos: existing.amountCentavos,
      externalPaymentRef: existing.externalPaymentRef,
      verifiedBy: existing.verifiedBy,
      verifiedAt: existing.verifiedAt,
      paidAt: existing.paidAt,
      notes: (incoming.notes as string | null) ?? existing.notes,
      updatedAt: nextUpdatedAt,
    };
  }

  const canOverwriteAmount =
    incoming.amountCentavos !== undefined &&
    (incomingStatus === "CONFIRMED" ||
      !["CONFIRMED", "VOIDED", "REFUNDED"].includes(existing.status));

  return {
    status: nextStatus,
    amountCentavos: canOverwriteAmount ? Number(incoming.amountCentavos) : existing.amountCentavos,
    externalPaymentRef:
      (incoming.externalPaymentRef as string | null) ?? existing.externalPaymentRef,
    verifiedBy: (incoming.verifiedBy as string | null) ?? existing.verifiedBy,
    verifiedAt: asNullableDate(incoming.verifiedAt) ?? existing.verifiedAt,
    paidAt: asNullableDate(incoming.paidAt) ?? existing.paidAt,
    notes: (incoming.notes as string | null) ?? existing.notes,
    updatedAt: nextUpdatedAt,
  };
}

/** Applies a single remote outbox event idempotently without re-emitting to sync_outbox. */
export async function applyRemoteSyncEvent(
  tx: DbTx,
  event: SyncEventEnvelope
): Promise<{ status: "APPLIED" | "DUPLICATE_SKIPPED"; conflict: boolean }> {
  if (event.schemaVersion !== SYNC_SCHEMA_VERSION) {
    throw new HttpError(400, "Unsupported sync event schema version");
  }
  if (event.payload.id !== undefined && String(event.payload.id) !== event.entityId) {
    throw new HttpError(400, "Sync payload id does not match event entityId");
  }

  const applied = await tx
    .insert(syncInboxApplied)
    .values({
      eventId: event.eventId,
      originNode: event.originNode,
    })
    .onConflictDoNothing({ target: syncInboxApplied.eventId })
    .returning({ eventId: syncInboxApplied.eventId });

  if (!applied[0]) {
    return { status: "DUPLICATE_SKIPPED", conflict: false };
  }

  const p = event.payload;
  const targetId = String(p.id ?? event.entityId);
  if (p._deleted === true) {
    await tx
      .insert(syncTombstones)
      .values({
        entityType: event.entityType,
        entityId: targetId,
        deletedAt: asDate(p.updatedAt, asDate(event.createdAt)),
        originNode: event.originNode,
      })
      .onConflictDoUpdate({
        target: [syncTombstones.entityType, syncTombstones.entityId],
        set: {
          deletedAt: sql`GREATEST(${syncTombstones.deletedAt}, excluded.deleted_at)`,
        },
      });
  } else {
    const [tombstone] = await tx
      .select({ entityId: syncTombstones.entityId })
      .from(syncTombstones)
      .where(
        and(
          eq(syncTombstones.entityType, event.entityType),
          eq(syncTombstones.entityId, targetId)
        )
      )
      .limit(1);
    if (tombstone) {
      return { status: "APPLIED", conflict: false };
    }
  }

  let conflict = false;

  switch (event.entityType) {
    case "staff_users": {
      const id = String(p.id ?? event.entityId);
      if (p._deleted === true) {
        await applyTombstoneDelete(
          tx,
          async (sp) => {
            await sp.delete(staffSessions).where(eq(staffSessions.staffUserId, id));
            await sp.delete(staffUsers).where(eq(staffUsers.id, id));
          },
          async () => {
            await tx.delete(staffSessions).where(eq(staffSessions.staffUserId, id));
            await tx
              .update(staffUsers)
              .set({ isActive: false, updatedAt: asDate(p.updatedAt) })
              .where(eq(staffUsers.id, id));
          }
        );
        break;
      }

      const existing = await tx.select().from(staffUsers).where(eq(staffUsers.id, id)).limit(1);
      if (!existing[0]) {
        await tx.insert(staffUsers).values({
          id,
          email: String(p.email),
          fullName: String(p.fullName),
          honorific: (p.honorific as string | null) ?? null,
          titleLabel: (p.titleLabel as string | null) ?? null,
          passwordHash: String(p.passwordHash),
          role: p.role as typeof staffUsers.$inferInsert.role,
          ministryId: (p.ministryId as string | null) ?? null,
          isActive: Boolean(p.isActive ?? true),
          originNode: event.originNode,
          updatedAt: asDate(p.updatedAt),
          createdAt: asDate(p.createdAt),
        });
      } else {
        const winner = resolveMutableLww(
          { version: 1, updatedAt: existing[0].updatedAt, originNode: existing[0].originNode },
          { version: 1, updatedAt: asDate(p.updatedAt), originNode: event.originNode }
        );
        if (winner === "remote") {
          const nextPasswordHash = String(p.passwordHash);
          const nextRole = p.role as typeof staffUsers.$inferInsert.role;
          const nextMinistryId = (p.ministryId as string | null) ?? null;
          const nextIsActive = Boolean(p.isActive ?? true);
          const shouldRevoke =
            nextPasswordHash !== existing[0].passwordHash ||
            nextRole !== existing[0].role ||
            nextMinistryId !== existing[0].ministryId ||
            !nextIsActive;

          await tx
            .update(staffUsers)
            .set({
              email: String(p.email),
              fullName: String(p.fullName),
              honorific: (p.honorific as string | null) ?? null,
              titleLabel: (p.titleLabel as string | null) ?? null,
              passwordHash: nextPasswordHash,
              role: nextRole,
              ministryId: nextMinistryId,
              isActive: nextIsActive,
              originNode: event.originNode,
              updatedAt: asDate(p.updatedAt),
            })
            .where(eq(staffUsers.id, id));

          if (shouldRevoke) {
            await tx.delete(staffSessions).where(eq(staffSessions.staffUserId, id));
          }
        }
      }
      break;
    }

    case "ministries": {
      const id = String(p.id ?? event.entityId);
      if (p._deleted === true) {
        await applyTombstoneDelete(
          tx,
          async (sp) => {
            await sp.delete(ministries).where(eq(ministries.id, id));
          },
          async () => {
            await tx
              .update(ministries)
              .set({ isActive: false, updatedAt: asDate(p.updatedAt) })
              .where(eq(ministries.id, id));
          }
        );
        break;
      }
      await tx
        .insert(ministries)
        .values({
          id,
          name: String(p.name),
          category: String(p.category),
          description: (p.description as string | null) ?? null,
          isActive: Boolean(p.isActive ?? true),
          originNode: event.originNode,
          updatedAt: asDate(p.updatedAt),
        })
        .onConflictDoUpdate({
          target: ministries.id,
          set: {
            name: String(p.name),
            category: String(p.category),
            description: (p.description as string | null) ?? null,
            isActive: Boolean(p.isActive ?? true),
            updatedAt: asDate(p.updatedAt),
          },
        });
      break;
    }

    case "facilities": {
      const id = String(p.id ?? event.entityId);
      if (p._deleted === true) {
        await applyTombstoneDelete(
          tx,
          async (sp) => {
            await sp.delete(facilities).where(eq(facilities.id, id));
          },
          async () => {
            await tx
              .update(facilities)
              .set({ isActive: false, updatedAt: asDate(p.updatedAt) })
              .where(eq(facilities.id, id));
          }
        );
        break;
      }
      await tx
        .insert(facilities)
        .values({
          id,
          name: String(p.name),
          capacity: typeof p.capacity === "number" ? p.capacity : null,
          suggestedFeeCentavos: Number(p.suggestedFeeCentavos ?? 0),
          isPublicBookable: Boolean(p.isPublicBookable ?? true),
          isActive: Boolean(p.isActive ?? true),
          originNode: event.originNode,
          updatedAt: asDate(p.updatedAt),
        })
        .onConflictDoUpdate({
          target: facilities.id,
          set: {
            name: String(p.name),
            capacity: typeof p.capacity === "number" ? p.capacity : null,
            suggestedFeeCentavos: Number(p.suggestedFeeCentavos ?? 0),
            isPublicBookable: Boolean(p.isPublicBookable ?? true),
            isActive: Boolean(p.isActive ?? true),
            updatedAt: asDate(p.updatedAt),
          },
        });
      break;
    }

    case "funds": {
      const id = String(p.id ?? event.entityId);
      if (p._deleted === true) {
        await applyTombstoneDelete(
          tx,
          async (sp) => {
            await sp.delete(funds).where(eq(funds.id, id));
          },
          async () => {
            await tx
              .update(funds)
              .set({ isActive: false, updatedAt: asDate(p.updatedAt) })
              .where(eq(funds.id, id));
          }
        );
        break;
      }
      const goalCentavos = p.goalCentavos != null ? Number(p.goalCentavos) : null;
      await tx
        .insert(funds)
        .values({
          id,
          code: String(p.code),
          name: String(p.name),
          description: (p.description as string | null) ?? null,
          goalCentavos: Number.isFinite(goalCentavos) ? goalCentavos : null,
          isPublicGivingEnabled: Boolean(p.isPublicGivingEnabled ?? true),
          isActive: Boolean(p.isActive ?? true),
          originNode: event.originNode,
          updatedAt: asDate(p.updatedAt),
        })
        .onConflictDoUpdate({
          target: funds.id,
          set: {
            name: String(p.name),
            description: (p.description as string | null) ?? null,
            goalCentavos: Number.isFinite(goalCentavos) ? goalCentavos : null,
            isPublicGivingEnabled: Boolean(p.isPublicGivingEnabled ?? true),
            isActive: Boolean(p.isActive ?? true),
            updatedAt: asDate(p.updatedAt),
          },
        });
      break;
    }

    case "audit_logs": {
      await tx
        .insert(auditLogs)
        .values({
          id: String(p.id ?? event.entityId),
          actorId: (p.actorId as string | null) ?? null,
          actorRole: String(p.actorRole),
          originNode: event.originNode,
          action: String(p.action),
          entityType: String(p.entityType),
          entityId: String(p.entityId),
          beforeState: (p.beforeState as Record<string, unknown> | null) ?? null,
          afterState: (p.afterState as Record<string, unknown> | null) ?? null,
          reason: (p.reason as string | null) ?? null,
          createdAt: asDate(p.createdAt),
        })
        .onConflictDoNothing({ target: auditLogs.id });
      break;
    }

    case "document_attachments": {
      const id = String(p.id ?? event.entityId);
      await tx
        .insert(documentAttachments)
        .values({
          id,
          ownerEntityType: String(p.ownerEntityType),
          ownerEntityId: String(p.ownerEntityId),
          documentLabel: String(p.documentLabel),
          sensitivity: String(p.sensitivity),
          storageKey: String(p.storageKey),
          originalFilename: String(p.originalFilename),
          mimeType: String(p.mimeType),
          sizeBytes: Number(p.sizeBytes),
          sha256Hex: String(p.sha256Hex),
          wrappedDek: (p.wrappedDek as string | null) ?? null,
          encryptionIv: (p.encryptionIv as string | null) ?? null,
          encryptionTag: (p.encryptionTag as string | null) ?? null,
          localSyncedAt: asNullableDate(p.localSyncedAt),
          cloudSyncedAt: asNullableDate(p.cloudSyncedAt),
          originNode: event.originNode,
          createdAt: asDate(p.createdAt),
        })
        .onConflictDoUpdate({
          target: documentAttachments.id,
          set: {
            localSyncedAt: sql`COALESCE(${documentAttachments.localSyncedAt}, excluded.local_synced_at)`,
            cloudSyncedAt: sql`COALESCE(${documentAttachments.cloudSyncedAt}, excluded.cloud_synced_at)`,
          },
        });
      break;
    }

    case "notification_outbox": {
      const id = String(p.id ?? event.entityId);
      const dedupeKey = String(p.dedupeKey);
      const remoteStatus = String(p.status ?? "PENDING");
      const remoteAttempts = Number(p.attemptCount ?? 0);
      const existingByDedupe = await tx
        .select()
        .from(notificationOutbox)
        .where(eq(notificationOutbox.dedupeKey, dedupeKey))
        .limit(1);
      const existing =
        existingByDedupe[0] ??
        (await tx.select().from(notificationOutbox).where(eq(notificationOutbox.id, id)).limit(1))[0];

      if (!existing) {
        await tx
          .insert(notificationOutbox)
          .values({
            id,
            dedupeKey,
            channel: String(p.channel ?? "EMAIL"),
            recipient: String(p.recipient),
            templateName: String(p.templateName),
            templateVars: (p.templateVars as Record<string, unknown>) ?? {},
            status: remoteStatus,
            attemptCount: remoteAttempts,
            providerMessageId: (p.providerMessageId as string | null) ?? null,
            lastError: (p.lastError as string | null) ?? null,
            sentAt: asNullableDate(p.sentAt),
            originNode: event.originNode,
            createdAt: asDate(p.createdAt),
          })
          .onConflictDoNothing({ target: notificationOutbox.dedupeKey });
      } else {
        const localRank = NOTIF_STATUS_RANK[existing.status] ?? 0;
        const remoteRank = NOTIF_STATUS_RANK[remoteStatus] ?? 0;
        const shouldAdvance =
          remoteRank > localRank ||
          (remoteStatus === existing.status && remoteAttempts > existing.attemptCount) ||
          (remoteStatus === "SENT" && existing.status === "FAILED_PERMANENT");
        if (shouldAdvance) {
          await tx
            .update(notificationOutbox)
            .set({
              status: remoteStatus,
              attemptCount: Math.max(existing.attemptCount, remoteAttempts),
              providerMessageId:
                (p.providerMessageId as string | null) ?? existing.providerMessageId,
              lastError: p.lastError !== undefined ? ((p.lastError as string | null) ?? null) : existing.lastError,
              sentAt: asNullableDate(p.sentAt) ?? existing.sentAt,
              claimedAt: null,
            })
            .where(eq(notificationOutbox.id, existing.id));
        }
      }
      break;
    }

    case "pledges": {
      const id = String(p.id ?? event.entityId);
      if (p._deleted === true) {
        await applyTombstoneDelete(
          tx,
          async (sp) => {
            await sp.delete(pledges).where(eq(pledges.id, id));
          },
          async () => {
            await tx
              .update(pledges)
              .set({ status: "CANCELLED", updatedAt: asDate(p.updatedAt) })
              .where(eq(pledges.id, id));
          }
        );
        break;
      }
      const existing = await tx.select().from(pledges).where(eq(pledges.id, id)).limit(1);
      if (!existing[0]) {
        await tx.insert(pledges).values({
          id,
          trackingCode: String(p.trackingCode),
          parishionerId: (p.parishionerId as string | null) ?? null,
          donorName: String(p.donorName),
          donorEmail: (p.donorEmail as string | null) ?? null,
          donorPhone: (p.donorPhone as string | null) ?? null,
          fundId: String(p.fundId),
          amountCentavos: Number(p.amountCentavos),
          frequency: String(p.frequency),
          status: String(p.status),
          startDate: String(p.startDate),
          endDate: (p.endDate as string | null) ?? null,
          originNode: event.originNode,
          updatedAt: asDate(p.updatedAt),
          createdAt: asDate(p.createdAt),
        });
      } else {
        const localStatus = existing[0].status;
        const remoteStatus = String(p.status ?? localStatus);
        const hasTerminal =
          localStatus === "COMPLETED" ||
          localStatus === "CANCELLED" ||
          remoteStatus === "COMPLETED" ||
          remoteStatus === "CANCELLED";

        if (hasTerminal) {
          const nextStatus = resolveStatusPrecedence(localStatus, remoteStatus);
          await tx
            .update(pledges)
            .set({ status: nextStatus, updatedAt: asDate(p.updatedAt) })
            .where(eq(pledges.id, id));
        } else {
          const winner = resolveMutableLww(
            { version: 1, updatedAt: existing[0].updatedAt, originNode: existing[0].originNode },
            { version: 1, updatedAt: asDate(p.updatedAt), originNode: event.originNode }
          );
          if (winner === "remote") {
            await tx
              .update(pledges)
              .set({
                donorName: p.donorName ? String(p.donorName) : existing[0].donorName,
                donorEmail:
                  p.donorEmail !== undefined ? ((p.donorEmail as string | null) ?? null) : existing[0].donorEmail,
                donorPhone:
                  p.donorPhone !== undefined ? ((p.donorPhone as string | null) ?? null) : existing[0].donorPhone,
                fundId: p.fundId ? String(p.fundId) : existing[0].fundId,
                amountCentavos:
                  p.amountCentavos !== undefined ? Number(p.amountCentavos) : existing[0].amountCentavos,
                frequency: p.frequency ? String(p.frequency) : existing[0].frequency,
                status: remoteStatus,
                startDate: p.startDate ? String(p.startDate) : existing[0].startDate,
                endDate: p.endDate !== undefined ? ((p.endDate as string | null) ?? null) : existing[0].endDate,
                originNode: event.originNode,
                updatedAt: asDate(p.updatedAt),
              })
              .where(eq(pledges.id, id));
          }
        }
      }
      break;
    }

    case "donations": {
      const id = String(p.id ?? event.entityId);
      const existing = await tx.select().from(donations).where(eq(donations.id, id)).limit(1);
      if (!existing[0]) {
        await tx.insert(donations).values({
          id,
          trackingCode: String(p.trackingCode),
          fundId: String(p.fundId),
          pledgeId: (p.pledgeId as string | null) ?? null,
          parishionerId: (p.parishionerId as string | null) ?? null,
          donorName: String(p.donorName),
          donorEmail: (p.donorEmail as string | null) ?? null,
          donorPhone: (p.donorPhone as string | null) ?? null,
          isAnonymous: Boolean(p.isAnonymous ?? false),
          baseAmountCentavos:
            p.baseAmountCentavos !== undefined && p.baseAmountCentavos !== null
              ? Number(p.baseAmountCentavos)
              : null,
          amountCentavos: Number(p.amountCentavos),
          channel: String(p.channel),
          status: String(p.status),
          idempotencyKey: (p.idempotencyKey as string | null) ?? null,
          externalPaymentRef: (p.externalPaymentRef as string | null) ?? null,
          proofAttachmentId: (p.proofAttachmentId as string | null) ?? null,
          verifiedBy: (p.verifiedBy as string | null) ?? null,
          verifiedAt: asNullableDate(p.verifiedAt),
          expiresAt: asNullableDate(p.expiresAt),
          paidAt: asNullableDate(p.paidAt),
          notes: (p.notes as string | null) ?? null,
          originNode: event.originNode,
          updatedAt: asDate(p.updatedAt),
          createdAt: asDate(p.createdAt),
        });
      } else {
        const patch = computeDonationSyncUpdate(existing[0], {
          status: p.status,
          amountCentavos: p.amountCentavos,
          externalPaymentRef: p.externalPaymentRef,
          verifiedBy: p.verifiedBy,
          verifiedAt: p.verifiedAt,
          paidAt: p.paidAt,
          notes: p.notes,
          originNode: event.originNode,
          updatedAt: asDate(p.updatedAt),
        });
        if (patch) {
          await tx.update(donations).set(patch).where(eq(donations.id, id));
        }
      }
      break;
    }

    case "mass_offertory_counts": {
      const id = String(p.id ?? event.entityId);
      const existing = await tx
        .select()
        .from(massOffertoryCounts)
        .where(eq(massOffertoryCounts.id, id))
        .limit(1);
      if (!existing[0]) {
        await tx.insert(massOffertoryCounts).values({
          id,
          massScheduleId: (p.massScheduleId as string | null) ?? null,
          massDate: String(p.massDate),
          massTimeLabel: String(p.massTimeLabel),
          fundId: String(p.fundId),
          denominations: (p.denominations as Record<string, number>) ?? {},
          totalCentavos: Number(p.totalCentavos),
          countedBy: String(p.countedBy),
          witnessName: String(p.witnessName),
          depositReference: (p.depositReference as string | null) ?? null,
          status: String(p.status ?? "RECORDED"),
          originNode: event.originNode,
          createdAt: asDate(p.createdAt),
        });
      } else {
        const nextStatus = resolveStatusPrecedence(
          existing[0].status,
          String(p.status ?? existing[0].status)
        );
        await tx
          .update(massOffertoryCounts)
          .set({
            status: nextStatus,
            depositReference:
              p.depositReference !== undefined
                ? ((p.depositReference as string | null) ?? existing[0].depositReference)
                : existing[0].depositReference,
          })
          .where(eq(massOffertoryCounts.id, id));
      }
      break;
    }

    case "official_receipts": {
      await tx
        .insert(officialReceipts)
        .values({
          id: String(p.id ?? event.entityId),
          orNumber: String(p.orNumber),
          originNode: event.originNode,
          verificationToken: String(p.verificationToken),
          sourceType: String(p.sourceType),
          sourceId: String(p.sourceId),
          fundId: String(p.fundId),
          payerName: String(p.payerName),
          amountCentavos: Number(p.amountCentavos),
          paymentMethod: String(p.paymentMethod),
          issuedBy: (p.issuedBy as string | null) ?? null,
          issuedAt: asDate(p.issuedAt),
          status: String(p.status ?? "ISSUED"),
        })
        .onConflictDoNothing({ target: officialReceipts.id });
      break;
    }

    case "receipt_voids": {
      const receiptId = String(p.officialReceiptId);
      await tx
        .insert(receiptVoids)
        .values({
          id: String(p.id ?? event.entityId),
          officialReceiptId: receiptId,
          voidedBy: String(p.voidedBy),
          reason: String(p.reason),
          originNode: event.originNode,
          voidedAt: asDate(p.voidedAt),
        })
        .onConflictDoNothing({ target: receiptVoids.id });
      await tx
        .update(officialReceipts)
        .set({ status: "VOIDED" })
        .where(eq(officialReceipts.id, receiptId));
      break;
    }

    case "ledger_entries": {
      await tx
        .insert(ledgerEntries)
        .values({
          id: String(p.id ?? event.entityId),
          entryDate: String(p.entryDate),
          entryType: String(p.entryType),
          category: String(p.category),
          fundId: String(p.fundId),
          paymentChannel: String(p.paymentChannel),
          amountCentavos: Number(p.amountCentavos),
          referenceType: (p.referenceType as string | null) ?? null,
          referenceId: (p.referenceId as string | null) ?? null,
          description: String(p.description),
          recordedBy: (p.recordedBy as string | null) ?? null,
          originNode: event.originNode,
          createdAt: asDate(p.createdAt),
        })
        .onConflictDoNothing({ target: ledgerEntries.id });
      break;
    }

    case "blog_posts": {
      const id = String(p.id ?? event.entityId);
      if (p._deleted === true) {
        await applyTombstoneDelete(
          tx,
          async (sp) => {
            await sp.delete(blogPosts).where(eq(blogPosts.id, id));
          },
          async () => {
            await tx
              .update(blogPosts)
              .set({ status: "ARCHIVED", updatedAt: asDate(p.updatedAt) })
              .where(eq(blogPosts.id, id));
          }
        );
        break;
      }
      const existing = await tx.select().from(blogPosts).where(eq(blogPosts.id, id));
      const baseSlug = String(p.slug);
      if (!existing[0]) {
        try {
          await tx.transaction(async (sp) => {
            await sp.insert(blogPosts).values({
              id,
              slug: baseSlug,
              title: String(p.title),
              category: String(p.category),
              excerpt: String(p.excerpt),
              content: String(p.content),
              coverImage: (p.coverImage as string | null) ?? null,
              authorName: String(p.authorName),
              status: String(p.status ?? "PUBLISHED"),
              publishedAt: asNullableDate(p.publishedAt),
              authorId: (p.authorId as string | null) ?? null,
              originNode: event.originNode,
              updatedAt: asDate(p.updatedAt),
              createdAt: asDate(p.createdAt),
            });
          });
        } catch (err) {
          if (extractPgCode(err) === "23505") {
            const disambiguatedSlug = `${baseSlug.slice(0, 152)}-${id.slice(0, 6)}`;
            await tx.insert(blogPosts).values({
              id,
              slug: disambiguatedSlug,
              title: String(p.title),
              category: String(p.category),
              excerpt: String(p.excerpt),
              content: String(p.content),
              coverImage: (p.coverImage as string | null) ?? null,
              authorName: String(p.authorName),
              status: String(p.status ?? "PUBLISHED"),
              publishedAt: asNullableDate(p.publishedAt),
              authorId: (p.authorId as string | null) ?? null,
              originNode: event.originNode,
              updatedAt: asDate(p.updatedAt),
              createdAt: asDate(p.createdAt),
            });
            await recordSyncConflict(
              tx,
              "blog_posts",
              id,
              { slug: baseSlug, note: `Renamed colliding slug to ${disambiguatedSlug}` },
              p,
              "SLUG_DISAMBIGUATED"
            );
            conflict = true;
          } else {
            throw err;
          }
        }
      } else {
        const winner = resolveMutableLww(
          {
            version: 1,
            updatedAt: existing[0].updatedAt,
            originNode: existing[0].originNode,
          },
          {
            version: 1,
            updatedAt: asDate(p.updatedAt),
            originNode: event.originNode,
          }
        );
        if (winner === "remote") {
          try {
            await tx.transaction(async (sp) => {
              await sp
                .update(blogPosts)
                .set({
                  slug: baseSlug,
                  title: String(p.title),
                  category: String(p.category),
                  excerpt: String(p.excerpt),
                  content: String(p.content),
                  coverImage: (p.coverImage as string | null) ?? null,
                  authorName: String(p.authorName),
                  status: String(p.status ?? existing[0].status),
                  publishedAt: asNullableDate(p.publishedAt),
                  originNode: event.originNode,
                  updatedAt: asDate(p.updatedAt),
                })
                .where(eq(blogPosts.id, id));
            });
          } catch (err) {
            if (extractPgCode(err) === "23505") {
              const disambiguatedSlug = `${baseSlug.slice(0, 152)}-${id.slice(0, 6)}`;
              await tx
                .update(blogPosts)
                .set({
                  slug: disambiguatedSlug,
                  title: String(p.title),
                  category: String(p.category),
                  excerpt: String(p.excerpt),
                  content: String(p.content),
                  coverImage: (p.coverImage as string | null) ?? null,
                  authorName: String(p.authorName),
                  status: String(p.status ?? existing[0].status),
                  publishedAt: asNullableDate(p.publishedAt),
                  originNode: event.originNode,
                  updatedAt: asDate(p.updatedAt),
                })
                .where(eq(blogPosts.id, id));
              await recordSyncConflict(
                tx,
                "blog_posts",
                id,
                { slug: existing[0].slug, note: `Renamed colliding slug to ${disambiguatedSlug}` },
                p,
                "SLUG_DISAMBIGUATED"
              );
              conflict = true;
            } else {
              throw err;
            }
          }
        }
      }
      break;
    }

    case "parish_priests": {
      const id = String(p.id ?? event.entityId);
      if (p._deleted === true) {
        await applyTombstoneDelete(tx, async (sp) => {
          await sp.delete(parishPriests).where(eq(parishPriests.id, id));
        });
        break;
      }
      const existing = await tx.select().from(parishPriests).where(eq(parishPriests.id, id));
      const ordinationYear =
        typeof p.ordinationYear === "number" && Number.isFinite(p.ordinationYear)
          ? p.ordinationYear
          : null;
      const sortOrder =
        typeof p.sortOrder === "number" && Number.isFinite(p.sortOrder) ? p.sortOrder : 0;

      if (!existing[0]) {
        await tx.insert(parishPriests).values({
          id,
          honorific: String(p.honorific ?? "Rev. Fr."),
          fullName: String(p.fullName),
          clergyRole: String(p.clergyRole) as ClergyRole,
          assignmentStatus: String(p.assignmentStatus ?? "CURRENT") as PriestAssignmentStatus,
          termStart: String(p.termStart),
          termEnd: (p.termEnd as string | null) ?? null,
          ordinationYear,
          portraitUrl: (p.portraitUrl as string | null) ?? null,
          bio: (p.bio as string | null) ?? null,
          motto: (p.motto as string | null) ?? null,
          sortOrder,
          staffUserId: (p.staffUserId as string | null) ?? null,
          originNode: event.originNode,
          updatedAt: asDate(p.updatedAt),
          createdAt: asDate(p.createdAt),
        });
      } else {
        const winner = resolveMutableLww(
          {
            version: 1,
            updatedAt: existing[0].updatedAt,
            originNode: existing[0].originNode,
          },
          {
            version: 1,
            updatedAt: asDate(p.updatedAt),
            originNode: event.originNode,
          }
        );
        if (winner === "remote") {
          await tx
            .update(parishPriests)
            .set({
              honorific: String(p.honorific ?? existing[0].honorific),
              fullName: String(p.fullName),
              clergyRole: String(p.clergyRole) as ClergyRole,
              assignmentStatus: String(
                p.assignmentStatus ?? existing[0].assignmentStatus
              ) as PriestAssignmentStatus,
              termStart: String(p.termStart),
              termEnd: (p.termEnd as string | null) ?? null,
              ordinationYear,
              portraitUrl: (p.portraitUrl as string | null) ?? null,
              bio: (p.bio as string | null) ?? null,
              motto: (p.motto as string | null) ?? null,
              sortOrder,
              staffUserId: (p.staffUserId as string | null) ?? null,
              originNode: event.originNode,
              updatedAt: asDate(p.updatedAt),
            })
            .where(eq(parishPriests.id, id));
        }
      }
      break;
    }

    default: {
      let handled = false;
      for (const fn of extraAppliers) {
        const res = await fn(tx, event);
        if (res) {
          handled = true;
          if (res.conflict) conflict = true;
          break;
        }
      }
      if (!handled) {
        // Forward-compatible: ignore unknown future entity types gracefully rather than blocking sync
        console.warn(`[sync-applier] Unknown entityType ignored: ${event.entityType}`);
      }
    }
  }

  return { status: "APPLIED", conflict };
}

export { resolveMutableLww, resolveStatusPrecedence };
