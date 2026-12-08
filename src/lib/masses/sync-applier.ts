import { and, eq, ne } from "drizzle-orm";
import { livestreamSessions, massIntentions, massSchedules } from "@/db/schema/masses";
import { HttpError } from "@/lib/http";
import { parseAndSanitizeLivestreamUrl, type LivestreamPlatform } from "@/lib/livestream/embed";
import {
  applyTombstoneDelete,
  registerSyncEntityApplier,
  resolveMutableLww,
  resolveStatusPrecedence,
} from "@/lib/sync/applier";
import { resolvePaymentStatusPrecedence } from "@/lib/sync/conflicts";

registerSyncEntityApplier(async (tx, event) => {
  const p = event.payload;
  const remoteUpdatedAt = p.updatedAt ? new Date(String(p.updatedAt)) : new Date();
  switch (event.entityType) {
    case "mass_schedules": {
      const id = String(p.id ?? event.entityId);
      if (p._deleted === true) {
        await applyTombstoneDelete(
          tx,
          async (sp) => {
            await sp.delete(massSchedules).where(eq(massSchedules.id, id));
          },
          async () => {
            await tx
              .update(massSchedules)
              .set({ isActive: false, updatedAt: remoteUpdatedAt })
              .where(eq(massSchedules.id, id));
          }
        );
        return { conflict: false };
      }

      const existing = await tx.select().from(massSchedules).where(eq(massSchedules.id, id)).limit(1);
      if (!existing[0]) {
        await tx.insert(massSchedules).values({
          id,
          title: String(p.title),
          dayOfWeek: typeof p.dayOfWeek === "number" ? p.dayOfWeek : null,
          specialDate: (p.specialDate as string | null) ?? null,
          startTimePht: String(p.startTimePht),
          language: String(p.language ?? "Tagalog"),
          isLivestreamed: Boolean(p.isLivestreamed ?? false),
          isActive: Boolean(p.isActive ?? true),
          originNode: event.originNode,
          updatedAt: remoteUpdatedAt,
        });
      } else {
        const winner = resolveMutableLww(
          { version: 1, updatedAt: existing[0].updatedAt, originNode: existing[0].originNode },
          { version: 1, updatedAt: remoteUpdatedAt, originNode: event.originNode }
        );
        if (winner === "remote") {
          await tx
            .update(massSchedules)
            .set({
              title: String(p.title),
              dayOfWeek: typeof p.dayOfWeek === "number" ? p.dayOfWeek : null,
              specialDate: (p.specialDate as string | null) ?? null,
              startTimePht: String(p.startTimePht),
              language: String(p.language ?? "Tagalog"),
              isLivestreamed: Boolean(p.isLivestreamed ?? false),
              isActive: Boolean(p.isActive ?? true),
              originNode: event.originNode,
              updatedAt: remoteUpdatedAt,
            })
            .where(eq(massSchedules.id, id));
        }
      }
      return { conflict: false };
    }

    case "mass_intentions": {
      const id = String(p.id ?? event.entityId);
      if (p._deleted === true) {
        await applyTombstoneDelete(
          tx,
          async (sp) => {
            await sp.delete(massIntentions).where(eq(massIntentions.id, id));
          },
          async () => {
            await tx
              .update(massIntentions)
              .set({ status: "CANCELLED", updatedAt: remoteUpdatedAt })
              .where(eq(massIntentions.id, id));
          }
        );
        return { conflict: false };
      }

      const existing = await tx
        .select()
        .from(massIntentions)
        .where(eq(massIntentions.id, id))
        .limit(1);
      if (!existing[0]) {
        await tx.insert(massIntentions).values({
          id,
          trackingCode: String(p.trackingCode),
          massScheduleId: (p.massScheduleId as string | null) ?? null,
          targetMassDate: String(p.targetMassDate),
          targetMassTime: String(p.targetMassTime),
          intentionType: String(p.intentionType),
          offeredFor: String(p.offeredFor),
          requestedByName: String(p.requestedByName),
          requestedByEmail: (p.requestedByEmail as string | null) ?? null,
          stipendCentavos: Number(p.stipendCentavos ?? 0),
          paymentStatus: String(p.paymentStatus ?? "NOT_REQUIRED"),
          donationId: (p.donationId as string | null) ?? null,
          status: String(p.status),
          approvedBy: (p.approvedBy as string | null) ?? null,
          originNode: event.originNode,
          updatedAt: remoteUpdatedAt,
          createdAt: p.createdAt ? new Date(String(p.createdAt)) : new Date(),
        });
      } else {
        const localStatus = existing[0].status;
        if (localStatus === "OFFERED") {
          return { conflict: false };
        }
        const remoteStatus = String(p.status ?? localStatus);
        const nextStatus = resolveStatusPrecedence(localStatus, remoteStatus, {
          localUpdatedAt: existing[0].updatedAt,
          remoteUpdatedAt,
        });
        const remotePaymentStatus =
          p.paymentStatus !== undefined ? String(p.paymentStatus) : existing[0].paymentStatus;
        const nextPaymentStatus = resolvePaymentStatusPrecedence(
          existing[0].paymentStatus,
          remotePaymentStatus
        );
        const winner = resolveMutableLww(
          { version: 1, updatedAt: existing[0].updatedAt, originNode: existing[0].originNode },
          { version: 1, updatedAt: remoteUpdatedAt, originNode: event.originNode }
        );
        const statusAdvancedByRemote = nextStatus !== localStatus;
        const paymentAdvancedByRemote = nextPaymentStatus !== existing[0].paymentStatus;

        if (statusAdvancedByRemote || paymentAdvancedByRemote || winner === "remote") {
          const applyContentFromRemote = winner === "remote" || statusAdvancedByRemote;
          const allowStipendOverwrite =
            paymentAdvancedByRemote ||
            (winner === "remote" && !["PAID", "VOIDED", "REFUNDED"].includes(existing[0].paymentStatus));

          await tx
            .update(massIntentions)
            .set({
              status: nextStatus,
              paymentStatus: nextPaymentStatus,
              ...(applyContentFromRemote
                ? {
                    massScheduleId:
                      p.massScheduleId !== undefined
                        ? ((p.massScheduleId as string | null) ?? null)
                        : existing[0].massScheduleId,
                    targetMassDate: p.targetMassDate
                      ? String(p.targetMassDate)
                      : existing[0].targetMassDate,
                    targetMassTime: p.targetMassTime
                      ? String(p.targetMassTime)
                      : existing[0].targetMassTime,
                    intentionType: p.intentionType
                      ? String(p.intentionType)
                      : existing[0].intentionType,
                    offeredFor: p.offeredFor ? String(p.offeredFor) : existing[0].offeredFor,
                    requestedByName: p.requestedByName
                      ? String(p.requestedByName)
                      : existing[0].requestedByName,
                    requestedByEmail:
                      p.requestedByEmail !== undefined
                        ? ((p.requestedByEmail as string | null) ?? null)
                        : existing[0].requestedByEmail,
                    approvedBy:
                      p.approvedBy !== undefined
                        ? ((p.approvedBy as string | null) ?? null)
                        : existing[0].approvedBy,
                  }
                : {}),
              ...(allowStipendOverwrite
                ? {
                    stipendCentavos:
                      p.stipendCentavos !== undefined
                        ? Number(p.stipendCentavos)
                        : existing[0].stipendCentavos,
                    donationId:
                      p.donationId !== undefined
                        ? ((p.donationId as string | null) ?? null)
                        : existing[0].donationId,
                  }
                : {}),
              originNode: winner === "remote" ? event.originNode : existing[0].originNode,
              updatedAt:
                remoteUpdatedAt > existing[0].updatedAt ? remoteUpdatedAt : existing[0].updatedAt,
            })
            .where(eq(massIntentions.id, id));
        }
      }
      return { conflict: false };
    }

    case "livestream_sessions": {
      const id = String(p.id ?? event.entityId);
      if (p._deleted === true) {
        await applyTombstoneDelete(
          tx,
          async (sp) => {
            await sp.delete(livestreamSessions).where(eq(livestreamSessions.id, id));
          },
          async () => {
            await tx
              .update(livestreamSessions)
              .set({ status: "ARCHIVED", updatedAt: remoteUpdatedAt })
              .where(eq(livestreamSessions.id, id));
          }
        );
        return { conflict: false };
      }

      const platform = String(p.platform ?? "");
      if (platform !== "YOUTUBE" && platform !== "FACEBOOK") {
        throw new HttpError(400, "Invalid livestream platform in sync payload");
      }
      let safeEmbedUrl: string;
      try {
        safeEmbedUrl = parseAndSanitizeLivestreamUrl(
          platform as LivestreamPlatform,
          String(p.sourceUrl ?? "")
        );
      } catch (err) {
        throw new HttpError(400, err instanceof Error ? err.message : "Invalid livestream URL in sync payload");
      }

      const existing = await tx
        .select()
        .from(livestreamSessions)
        .where(eq(livestreamSessions.id, id))
        .limit(1);
      const remoteStatus = String(p.status);
      let appliedLive = false;

      if (!existing[0]) {
        await tx.insert(livestreamSessions).values({
          id,
          title: String(p.title),
          platform,
          sourceUrl: String(p.sourceUrl),
          embedUrl: safeEmbedUrl,
          massScheduleId: (p.massScheduleId as string | null) ?? null,
          scheduledStartAt: new Date(String(p.scheduledStartAt)),
          status: remoteStatus,
          celebrantName: (p.celebrantName as string | null) ?? null,
          publishedBy: String(p.publishedBy),
          originNode: event.originNode,
          updatedAt: remoteUpdatedAt,
        });
        appliedLive = remoteStatus === "LIVE";
      } else {
        const winner = resolveMutableLww(
          { version: 1, updatedAt: existing[0].updatedAt, originNode: existing[0].originNode },
          { version: 1, updatedAt: remoteUpdatedAt, originNode: event.originNode }
        );
        if (winner === "remote") {
          await tx
            .update(livestreamSessions)
            .set({
              title: String(p.title),
              platform,
              sourceUrl: String(p.sourceUrl),
              embedUrl: safeEmbedUrl,
              massScheduleId:
                p.massScheduleId !== undefined
                  ? ((p.massScheduleId as string | null) ?? null)
                  : null,
              scheduledStartAt: new Date(String(p.scheduledStartAt)),
              status: remoteStatus,
              celebrantName: (p.celebrantName as string | null) ?? null,
              originNode: event.originNode,
              updatedAt: remoteUpdatedAt,
            })
            .where(eq(livestreamSessions.id, id));
          appliedLive = remoteStatus === "LIVE";
        }
      }

      if (appliedLive) {
        await tx
          .update(livestreamSessions)
          .set({ status: "ARCHIVED", updatedAt: remoteUpdatedAt })
          .where(and(eq(livestreamSessions.status, "LIVE"), ne(livestreamSessions.id, id)));
      }
      return { conflict: false };
    }

    default:
      return null;
  }
});
