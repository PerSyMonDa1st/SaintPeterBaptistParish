import { eq } from "drizzle-orm";
import { livestreamSessions, massIntentions, massSchedules } from "@/db/schema/masses";
import { registerSyncEntityApplier, resolveStatusPrecedence } from "@/lib/sync/applier";

registerSyncEntityApplier(async (tx, event) => {
  const p = event.payload;
  switch (event.entityType) {
    case "mass_schedules": {
      const id = String(p.id ?? event.entityId);
      await tx
        .insert(massSchedules)
        .values({
          id,
          title: String(p.title),
          dayOfWeek: typeof p.dayOfWeek === "number" ? p.dayOfWeek : null,
          specialDate: (p.specialDate as string | null) ?? null,
          startTimePht: String(p.startTimePht),
          language: String(p.language ?? "Tagalog"),
          isLivestreamed: Boolean(p.isLivestreamed ?? false),
          isActive: Boolean(p.isActive ?? true),
          originNode: event.originNode,
          updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
        })
        .onConflictDoUpdate({
          target: massSchedules.id,
          set: {
            title: String(p.title),
            dayOfWeek: typeof p.dayOfWeek === "number" ? p.dayOfWeek : null,
            specialDate: (p.specialDate as string | null) ?? null,
            startTimePht: String(p.startTimePht),
            language: String(p.language ?? "Tagalog"),
            isLivestreamed: Boolean(p.isLivestreamed ?? false),
            isActive: Boolean(p.isActive ?? true),
            updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
          },
        });
      return { conflict: false };
    }

    case "mass_intentions": {
      const id = String(p.id ?? event.entityId);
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
          donationId: (p.donationId as string | null) ?? null,
          status: String(p.status),
          approvedBy: (p.approvedBy as string | null) ?? null,
          originNode: event.originNode,
          updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
          createdAt: p.createdAt ? new Date(String(p.createdAt)) : new Date(),
        });
      } else {
        const nextStatus = resolveStatusPrecedence(
          existing[0].status,
          String(p.status ?? existing[0].status)
        );
        await tx
          .update(massIntentions)
          .set({
            status: nextStatus,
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
            intentionType: p.intentionType ? String(p.intentionType) : existing[0].intentionType,
            offeredFor: p.offeredFor ? String(p.offeredFor) : existing[0].offeredFor,
            requestedByName: p.requestedByName
              ? String(p.requestedByName)
              : existing[0].requestedByName,
            requestedByEmail:
              p.requestedByEmail !== undefined
                ? ((p.requestedByEmail as string | null) ?? null)
                : existing[0].requestedByEmail,
            stipendCentavos:
              p.stipendCentavos !== undefined
                ? Number(p.stipendCentavos)
                : existing[0].stipendCentavos,
            approvedBy: (p.approvedBy as string | null) ?? existing[0].approvedBy,
            updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
          })
          .where(eq(massIntentions.id, id));
      }
      return { conflict: false };
    }

    case "livestream_sessions": {
      const id = String(p.id ?? event.entityId);
      await tx
        .insert(livestreamSessions)
        .values({
          id,
          title: String(p.title),
          platform: String(p.platform),
          sourceUrl: String(p.sourceUrl),
          embedUrl: String(p.embedUrl),
          massScheduleId: (p.massScheduleId as string | null) ?? null,
          scheduledStartAt: new Date(String(p.scheduledStartAt)),
          status: String(p.status),
          celebrantName: (p.celebrantName as string | null) ?? null,
          publishedBy: String(p.publishedBy),
          originNode: event.originNode,
          updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
        })
        .onConflictDoUpdate({
          target: livestreamSessions.id,
          set: {
            title: String(p.title),
            platform: String(p.platform),
            sourceUrl: String(p.sourceUrl),
            embedUrl: String(p.embedUrl),
            massScheduleId:
              p.massScheduleId !== undefined ? ((p.massScheduleId as string | null) ?? null) : null,
            scheduledStartAt: new Date(String(p.scheduledStartAt)),
            status: String(p.status),
            celebrantName: (p.celebrantName as string | null) ?? null,
            updatedAt: p.updatedAt ? new Date(String(p.updatedAt)) : new Date(),
          },
        });
      return { conflict: false };
    }

    default:
      return null;
  }
});
