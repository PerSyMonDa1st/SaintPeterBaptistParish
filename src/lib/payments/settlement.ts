import { and, desc, eq, gte, inArray, lte, or, sql } from "drizzle-orm";
import type { DbTx } from "@/db";
import type { NodeOrigin } from "@/db/schema/common";
import { donations, funds, inboundBankCredits, officialReceipts } from "@/db/schema/finance";
import { massIntentions } from "@/db/schema/masses";
import { getEnv } from "@/lib/env";
import { formatPhp, MAX_CENTAVOS } from "@/lib/finance/centavos";
import { postLedgerEntry } from "@/lib/finance/ledger";
import { issueOfficialReceipt, type ReceiptPaymentMethod } from "@/lib/finance/receipts";
import { extractPgCode, HttpError } from "@/lib/http";
import { enqueueNotification } from "@/lib/notifications/enqueue";
import { normalizeBankReference, screenIntentionContent } from "@/lib/payments/maribank-email";
import { emitOutboxEvent } from "@/lib/sync/outbox";

export const RECENTLY_EXPIRED_GRACE_MS = 15 * 60_000;
export const MAX_ACTIVE_MARIBANK_SESSIONS_PER_EMAIL = 3;

export function mapChannelToPaymentMethod(channel: string): ReceiptPaymentMethod {
  if (channel === "MARIBANK_QRPH" || channel.includes("QRPH")) return "QRPH";
  if (channel.includes("GCASH")) return "GCASH";
  if (channel.includes("MAYA")) return "MAYA";
  if (channel.includes("CARD")) return "CARD";
  if (channel === "XENDIT" || channel.includes("BANK")) return "BANK_TRANSFER";
  if (channel === "WALK_IN_CASH") return "CASH";
  return "BANK_TRANSFER";
}

function shuffleOffsets(offsets: number[]): number[] {
  const arr = [...offsets];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export async function expireStaleMariBankSessions(
  tx: DbTx,
  now: Date = new Date()
): Promise<{ expiredDonationsCount: number; expiredIntentionsCount: number }> {
  const expiredDonations = await tx
    .update(donations)
    .set({ status: "EXPIRED", updatedAt: now })
    .where(
      and(
        eq(donations.channel, "MARIBANK_QRPH"),
        eq(donations.status, "PENDING_PAYMENT"),
        lte(donations.expiresAt, now)
      )
    )
    .returning();

  for (const d of expiredDonations) {
    await emitOutboxEvent(tx, {
      entityType: "donations",
      entityId: d.id,
      operation: "STATE_TRANSITION",
      originNode: d.originNode,
      payload: {
        ...d,
        status: "EXPIRED",
        expiresAt: d.expiresAt ? d.expiresAt.toISOString() : null,
        paidAt: d.paidAt ? d.paidAt.toISOString() : null,
        verifiedAt: d.verifiedAt ? d.verifiedAt.toISOString() : null,
        updatedAt: now.toISOString(),
        createdAt: d.createdAt.toISOString(),
      },
    });
  }

  let expiredIntentionsCount = 0;
  if (expiredDonations.length > 0) {
    const expiredIds = expiredDonations.map((d) => d.id);
    const expiredIntentions = await tx
      .update(massIntentions)
      .set({
        status: "CANCELLED",
        paymentStatus: "EXPIRED",
        updatedAt: now,
      })
      .where(
        and(
          inArray(massIntentions.donationId, expiredIds),
          eq(massIntentions.status, "AWAITING_PAYMENT")
        )
      )
      .returning();

    expiredIntentionsCount = expiredIntentions.length;
    for (const m of expiredIntentions) {
      await emitOutboxEvent(tx, {
        entityType: "mass_intentions",
        entityId: m.id,
        operation: "UPSERT",
        originNode: m.originNode,
        payload: {
          ...m,
          status: "CANCELLED",
          paymentStatus: "EXPIRED",
          updatedAt: now.toISOString(),
          createdAt: m.createdAt.toISOString(),
        },
      });
    }
  }

  await tx
    .delete(inboundBankCredits)
    .where(and(eq(inboundBankCredits.status, "UNMATCHED"), lte(inboundBankCredits.expiresAt, now)));

  return {
    expiredDonationsCount: expiredDonations.length,
    expiredIntentionsCount,
  };
}

export interface InsertUniqueMariBankDonationParams {
  id: string;
  trackingCode: string;
  fundId: string;
  pledgeId?: string | null;
  parishionerId?: string | null;
  donorName: string;
  donorEmail?: string | null;
  donorPhone?: string | null;
  isAnonymous?: boolean;
  baseAmountCentavos: number;
  idempotencyKey?: string | null;
  notes?: string | null;
  originNode: NodeOrigin;
  expiresAt: Date;
  now?: Date;
}

export async function insertUniqueMariBankDonation(
  tx: DbTx,
  params: InsertUniqueMariBankDonationParams
) {
  const now = params.now ?? new Date();
  await expireStaleMariBankSessions(tx, now);

  if (
    !Number.isSafeInteger(params.baseAmountCentavos) ||
    params.baseAmountCentavos < 100 ||
    params.baseAmountCentavos > MAX_CENTAVOS - 200
  ) {
    throw new HttpError(400, "Amount is outside allowed limits for QR Ph verification");
  }

  const normalizedEmail = params.donorEmail?.trim().toLowerCase();
  if (normalizedEmail) {
    const activeForEmail = await tx
      .select({ id: donations.id })
      .from(donations)
      .where(
        and(
          eq(donations.channel, "MARIBANK_QRPH"),
          eq(donations.status, "PENDING_PAYMENT"),
          sql`lower(${donations.donorEmail}) = ${normalizedEmail}`
        )
      )
      .limit(MAX_ACTIVE_MARIBANK_SESSIONS_PER_EMAIL);
    if (activeForEmail.length >= MAX_ACTIVE_MARIBANK_SESSIONS_PER_EMAIL) {
      throw new HttpError(
        429,
        "You already have several pending payment sessions. Please complete or wait for an existing session to expire."
      );
    }
  }

  const recentlyExpiredCutoff = new Date(now.getTime() - RECENTLY_EXPIRED_GRACE_MS);
  const occupiedRows = await tx
    .select({ amountCentavos: donations.amountCentavos })
    .from(donations)
    .where(
      and(
        eq(donations.channel, "MARIBANK_QRPH"),
        or(
          eq(donations.status, "PENDING_PAYMENT"),
          and(eq(donations.status, "EXPIRED"), gte(donations.expiresAt, recentlyExpiredCutoff))
        ),
        gte(donations.amountCentavos, params.baseAmountCentavos + 1),
        lte(donations.amountCentavos, params.baseAmountCentavos + 199)
      )
    );
  const occupied = new Set(occupiedRows.map((r) => r.amountCentavos));

  const primary = shuffleOffsets(Array.from({ length: 99 }, (_, i) => i + 1));
  const fallback = shuffleOffsets(Array.from({ length: 99 }, (_, i) => i + 101));
  const candidates = [...primary, ...fallback]
    .map((offset) => params.baseAmountCentavos + offset)
    .filter((amt) => !occupied.has(amt));

  if (candidates.length === 0) {
    throw new HttpError(
      503,
      "Many parishioners are currently checking out with this exact amount. Please try again in a moment."
    );
  }

  const maxAttempts = Math.min(5, candidates.length);
  for (let i = 0; i < maxAttempts; i++) {
    const candidateAmount = candidates[i];
    const record = {
      id: params.id,
      trackingCode: params.trackingCode,
      fundId: params.fundId,
      pledgeId: params.pledgeId ?? null,
      parishionerId: params.parishionerId ?? null,
      donorName: params.donorName,
      donorEmail: params.donorEmail ?? null,
      donorPhone: params.donorPhone ?? null,
      isAnonymous: params.isAnonymous ?? false,
      baseAmountCentavos: params.baseAmountCentavos,
      amountCentavos: candidateAmount,
      channel: "MARIBANK_QRPH",
      status: "PENDING_PAYMENT",
      idempotencyKey: params.idempotencyKey ?? null,
      externalPaymentRef: null,
      proofAttachmentId: null,
      verifiedBy: null,
      verifiedAt: null,
      expiresAt: params.expiresAt,
      paidAt: null,
      notes: params.notes ?? null,
      originNode: params.originNode,
      updatedAt: now,
      createdAt: now,
    };

    try {
      await tx.transaction(async (sp) => {
        await sp.insert(donations).values(record);
      });
      await emitOutboxEvent(tx, {
        entityType: "donations",
        entityId: params.id,
        operation: "APPEND",
        originNode: params.originNode,
        payload: {
          ...record,
          expiresAt: params.expiresAt.toISOString(),
          updatedAt: now.toISOString(),
          createdAt: now.toISOString(),
        },
      });
      return record;
    } catch (err) {
      if (extractPgCode(err) === "23505" && i + 1 < maxAttempts) {
        continue;
      }
      throw err;
    }
  }

  throw new HttpError(503, "Unable to allocate a unique payment amount right now. Please retry.");
}

export type ConfirmPaidDonationResult =
  | { outcome: "not_found" }
  | { outcome: "blocked"; reason: string }
  | {
      outcome: "already_confirmed" | "confirmed";
      orNumber: string;
      receiptId: string;
      settledAmountCentavos: number;
      amountAdjusted: boolean;
      trackingCode: string;
      massIntentionStatus?: string;
    };

export async function confirmPaidDonation(
  tx: DbTx,
  input: {
    donationId: string;
    externalPaymentRef?: string | null;
    actualAmountCentavos?: number;
    paymentMethod?: ReceiptPaymentMethod;
    paidAt?: Date;
    matchNote?: string | null;
    allowExpired?: boolean;
    originNode?: NodeOrigin;
  }
): Promise<ConfirmPaidDonationResult> {
  const donationRows = await tx
    .select()
    .from(donations)
    .where(eq(donations.id, input.donationId))
    .for("update")
    .limit(1);
  const donation = donationRows[0];
  if (!donation) return { outcome: "not_found" };

  if (donation.status === "CONFIRMED") {
    const [receiptRow] = await tx
      .select({ id: officialReceipts.id, orNumber: officialReceipts.orNumber })
      .from(officialReceipts)
      .where(
        and(
          eq(officialReceipts.sourceType, "DONATION"),
          eq(officialReceipts.sourceId, donation.id),
          eq(officialReceipts.status, "ISSUED")
        )
      )
      .limit(1);
    const [intentionRow] = await tx
      .select({ trackingCode: massIntentions.trackingCode, status: massIntentions.status })
      .from(massIntentions)
      .where(eq(massIntentions.donationId, donation.id))
      .limit(1);

    return {
      outcome: "already_confirmed",
      orNumber: receiptRow?.orNumber ?? "",
      receiptId: receiptRow?.id ?? "",
      settledAmountCentavos: donation.amountCentavos,
      amountAdjusted: false,
      trackingCode: intentionRow?.trackingCode ?? donation.trackingCode,
      ...(intentionRow ? { massIntentionStatus: intentionRow.status } : {}),
    };
  }

  const allowedFrom =
    donation.status === "PENDING_PAYMENT" ||
    donation.status === "PENDING_VERIFICATION" ||
    (input.allowExpired === true && donation.status === "EXPIRED");

  if (!allowedFrom) {
    return { outcome: "blocked", reason: donation.status };
  }

  const originNode = input.originNode ?? getEnv().NODE_ORIGIN;
  const now = new Date();
  const paidAt = input.paidAt ?? now;
  const settledAmount = input.actualAmountCentavos ?? donation.amountCentavos;
  const amountAdjusted = settledAmount !== donation.amountCentavos;
  const nextExternalRef = input.externalPaymentRef ?? donation.externalPaymentRef;

  const noteParts: string[] = [];
  if (donation.notes) noteParts.push(donation.notes);
  if (amountAdjusted) {
    noteParts.push(
      `Adjusted from ${formatPhp(donation.amountCentavos)} to bank-confirmed ${formatPhp(settledAmount)}`
    );
  }
  if (input.matchNote) noteParts.push(input.matchNote);
  const nextNotes = noteParts.length > 0 ? noteParts.join("\n") : null;

  await tx
    .update(donations)
    .set({
      status: "CONFIRMED",
      amountCentavos: settledAmount,
      externalPaymentRef: nextExternalRef,
      verifiedAt: now,
      paidAt,
      notes: nextNotes,
      updatedAt: now,
    })
    .where(eq(donations.id, donation.id));

  await emitOutboxEvent(tx, {
    entityType: "donations",
    entityId: donation.id,
    operation: "STATE_TRANSITION",
    originNode,
    payload: {
      ...donation,
      status: "CONFIRMED",
      amountCentavos: settledAmount,
      externalPaymentRef: nextExternalRef,
      verifiedAt: now.toISOString(),
      paidAt: paidAt.toISOString(),
      expiresAt: donation.expiresAt ? donation.expiresAt.toISOString() : null,
      notes: nextNotes,
      updatedAt: now.toISOString(),
      createdAt: donation.createdAt.toISOString(),
    },
  });

  const paymentMethod = input.paymentMethod ?? mapChannelToPaymentMethod(donation.channel);
  const receipt = await issueOfficialReceipt(tx, {
    sourceType: "DONATION",
    sourceId: donation.id,
    fundId: donation.fundId,
    payerName: donation.donorName,
    amountCentavos: settledAmount,
    paymentMethod,
    issuedBy: null,
    originNode,
  });

  await postLedgerEntry(tx, {
    entryType: "INCOME",
    category: "DONATION",
    fundId: donation.fundId,
    paymentChannel: donation.channel,
    amountCentavos: settledAmount,
    referenceType: "OFFICIAL_RECEIPT",
    referenceId: receipt.id,
    description: `Online donation ${receipt.orNumber} (${donation.donorName})`,
    recordedBy: null,
    originNode,
  });

  let emailTrackingCode = donation.trackingCode;
  let massIntentionStatus: string | undefined;

  const intentionRows = await tx
    .select()
    .from(massIntentions)
    .where(eq(massIntentions.donationId, donation.id))
    .for("update")
    .limit(1);
  const intention = intentionRows[0];

  if (intention) {
    const screen = screenIntentionContent(`${intention.offeredFor} ${intention.requestedByName}`);
    const nextIntentionStatus =
      intention.status === "OFFERED"
        ? "OFFERED"
        : screen.flagged
          ? "PENDING_REVIEW"
          : "CONFIRMED";

    await tx
      .update(massIntentions)
      .set({
        stipendCentavos: settledAmount,
        paymentStatus: "PAID",
        status: nextIntentionStatus,
        updatedAt: now,
      })
      .where(eq(massIntentions.id, intention.id));

    await emitOutboxEvent(tx, {
      entityType: "mass_intentions",
      entityId: intention.id,
      operation: "UPSERT",
      originNode,
      payload: {
        ...intention,
        stipendCentavos: settledAmount,
        paymentStatus: "PAID",
        status: nextIntentionStatus,
        updatedAt: now.toISOString(),
        createdAt: intention.createdAt.toISOString(),
      },
    });

    emailTrackingCode = intention.trackingCode;
    massIntentionStatus = nextIntentionStatus;
  }

  const fundRows = await tx.select().from(funds).where(eq(funds.id, donation.fundId)).limit(1);

  await enqueueNotification(tx, {
    recipient: donation.donorEmail,
    templateName: "DONATION_RECEIPT",
    entityId: donation.id,
    eventVersion: "confirmed",
    templateVars: {
      orNumber: receipt.orNumber,
      amountFormatted: formatPhp(settledAmount),
      fundName: fundRows[0]?.name ?? "Parish Fund",
      trackingCode: emailTrackingCode,
    },
    originNode,
  });

  return {
    outcome: "confirmed",
    orNumber: receipt.orNumber,
    receiptId: receipt.id,
    settledAmountCentavos: settledAmount,
    amountAdjusted,
    trackingCode: emailTrackingCode,
    ...(massIntentionStatus ? { massIntentionStatus } : {}),
  };
}

export async function reconcileInboundCredit(
  tx: DbTx,
  creditId: string,
  originNode?: NodeOrigin
): Promise<{
  matched: boolean;
  orNumber?: string;
  trackingCode?: string;
  donationId?: string;
}> {
  const creditRows = await tx
    .select()
    .from(inboundBankCredits)
    .where(eq(inboundBankCredits.id, creditId))
    .for("update")
    .limit(1);
  const credit = creditRows[0];
  if (!credit || credit.status !== "UNMATCHED") {
    return { matched: false };
  }

  const now = new Date();
  const normalizedRef = normalizeBankReference(credit.referenceNo);

  // 0. Consume credits whose reference was already manually confirmed
  const [alreadyConfirmed] = await tx
    .select({ id: donations.id, trackingCode: donations.trackingCode })
    .from(donations)
    .where(
      and(
        eq(donations.status, "CONFIRMED"),
        sql`upper(regexp_replace(coalesce(${donations.externalPaymentRef}, ''), '[[:space:]]+', '', 'g')) = ${normalizedRef}`
      )
    )
    .limit(1);
  if (alreadyConfirmed) {
    await tx
      .update(inboundBankCredits)
      .set({
        status: "MATCHED",
        matchedDonationId: alreadyConfirmed.id,
        matchedAt: now,
        matchMethod: "MANUAL",
      })
      .where(eq(inboundBankCredits.id, credit.id));
    return {
      matched: true,
      donationId: alreadyConfirmed.id,
      trackingCode: alreadyConfirmed.trackingCode,
    };
  }

  const minCreatedSlackMs = 2 * 60_000;
  const maxCreatedBeforeTx = new Date(credit.transactionAt.getTime() + minCreatedSlackMs);
  const minExpiresAfterTx = new Date(credit.transactionAt.getTime() - 10 * 60_000);
  const recentlyExpiredCutoff = new Date(now.getTime() - RECENTLY_EXPIRED_GRACE_MS);
  const expiredMinCutoff = new Date(credit.transactionAt.getTime() - 5 * 60_000);

  let targetDonationId: string | null = null;
  let matchMethod: "EXACT_AMOUNT" | "REFERENCE_CLAIM" = "EXACT_AMOUNT";
  let allowExpired = false;

  // 1. Active vs recently-EXPIRED MARIBANK_QRPH matching unique amountCentavos within window
  const [activeMatches, expiredMatches] = await Promise.all([
    tx
      .select({ id: donations.id })
      .from(donations)
      .where(
        and(
          eq(donations.channel, "MARIBANK_QRPH"),
          eq(donations.status, "PENDING_PAYMENT"),
          eq(donations.amountCentavos, credit.amountCentavos),
          lte(donations.createdAt, maxCreatedBeforeTx),
          gte(donations.expiresAt, minExpiresAfterTx)
        )
      )
      .limit(2),
    tx
      .select({ id: donations.id })
      .from(donations)
      .where(
        and(
          eq(donations.channel, "MARIBANK_QRPH"),
          eq(donations.status, "EXPIRED"),
          eq(donations.amountCentavos, credit.amountCentavos),
          lte(donations.createdAt, maxCreatedBeforeTx),
          gte(donations.expiresAt, recentlyExpiredCutoff),
          gte(donations.expiresAt, expiredMinCutoff)
        )
      )
      .orderBy(desc(donations.createdAt))
      .limit(2),
  ]);

  if (activeMatches.length === 1 && expiredMatches.length === 0) {
    targetDonationId = activeMatches[0].id;
    matchMethod = "EXACT_AMOUNT";
  }

  // 2. Fallback: MANUAL_BANK_TRANSFER PENDING_VERIFICATION donation with matching normalized externalPaymentRef & exact amount
  if (!targetDonationId) {
    const refMatches = await tx
      .select({ id: donations.id })
      .from(donations)
      .where(
        and(
          eq(donations.channel, "MANUAL_BANK_TRANSFER"),
          eq(donations.status, "PENDING_VERIFICATION"),
          eq(donations.amountCentavos, credit.amountCentavos),
          sql`upper(regexp_replace(coalesce(${donations.externalPaymentRef}, ''), '[[:space:]]+', '', 'g')) = ${normalizedRef}`
        )
      )
      .limit(2);
    if (refMatches.length === 1) {
      targetDonationId = refMatches[0].id;
      matchMethod = "REFERENCE_CLAIM";
    }
  }

  // 3. Single unambiguous recently-EXPIRED MARIBANK_QRPH donation (expired <= 15m ago)
  if (!targetDonationId && activeMatches.length === 0 && expiredMatches.length === 1) {
    targetDonationId = expiredMatches[0].id;
    matchMethod = "EXACT_AMOUNT";
    allowExpired = true;
  }

  if (!targetDonationId) {
    return { matched: false };
  }

  const confirmed = await confirmPaidDonation(tx, {
    donationId: targetDonationId,
    externalPaymentRef: credit.referenceNo,
    actualAmountCentavos: credit.amountCentavos,
    paymentMethod: "QRPH",
    paidAt: credit.transactionAt,
    allowExpired,
    matchNote: `Auto-verified via MariBank alert (${credit.referenceNo})`,
    originNode,
  });

  if (confirmed.outcome !== "confirmed" && confirmed.outcome !== "already_confirmed") {
    return { matched: false };
  }

  await tx
    .update(inboundBankCredits)
    .set({
      status: "MATCHED",
      matchedDonationId: targetDonationId,
      matchedAt: now,
      matchMethod,
    })
    .where(eq(inboundBankCredits.id, credit.id));

  return {
    matched: true,
    orNumber: confirmed.orNumber,
    trackingCode: confirmed.trackingCode,
    donationId: targetDonationId,
  };
}

export async function claimPaymentByReference(
  tx: DbTx,
  input: {
    trackingCode: string;
    referenceNo: string;
    originNode?: NodeOrigin;
  }
): Promise<{
  trackingCode: string;
  status: "CONFIRMED";
  orNumber: string;
  settledAmountCentavos: number;
  amountAdjusted: boolean;
  receiptPdfUrl: string;
}> {
  const cleanCode = input.trackingCode.trim().toUpperCase();
  const normalizedRef = normalizeBankReference(input.referenceNo);

  let donationId: string | null = null;
  let userTrackingCode = cleanCode;

  const directRows = await tx
    .select({ id: donations.id, trackingCode: donations.trackingCode })
    .from(donations)
    .where(eq(donations.trackingCode, cleanCode))
    .limit(1);

  if (directRows[0]) {
    donationId = directRows[0].id;
    userTrackingCode = directRows[0].trackingCode;
  } else {
    const massRows = await tx
      .select({ donationId: massIntentions.donationId, trackingCode: massIntentions.trackingCode })
      .from(massIntentions)
      .where(eq(massIntentions.trackingCode, cleanCode))
      .limit(1);
    if (massRows[0]?.donationId) {
      donationId = massRows[0].donationId;
      userTrackingCode = massRows[0].trackingCode;
    }
  }

  if (!donationId) {
    throw new HttpError(404, "Tracking code not found");
  }

  const donationRows = await tx
    .select()
    .from(donations)
    .where(eq(donations.id, donationId))
    .for("update")
    .limit(1);
  const donation = donationRows[0];
  if (!donation) {
    throw new HttpError(404, "Tracking code not found");
  }

  if (donation.status === "CONFIRMED") {
    const [receiptRow] = await tx
      .select({ orNumber: officialReceipts.orNumber })
      .from(officialReceipts)
      .where(
        and(
          eq(officialReceipts.sourceType, "DONATION"),
          eq(officialReceipts.sourceId, donation.id),
          eq(officialReceipts.status, "ISSUED")
        )
      )
      .limit(1);
    return {
      trackingCode: userTrackingCode,
      status: "CONFIRMED",
      orNumber: receiptRow?.orNumber ?? "",
      settledAmountCentavos: donation.amountCentavos,
      amountAdjusted: false,
      receiptPdfUrl: `/api/public/track/${encodeURIComponent(userTrackingCode)}/receipt.pdf`,
    };
  }

  if (["VOIDED", "REJECTED", "FAILED", "REFUNDED"].includes(donation.status)) {
    throw new HttpError(409, `This transaction cannot be claimed because its status is ${donation.status}.`);
  }

  const creditRows = await tx
    .select()
    .from(inboundBankCredits)
    .where(
      and(
        eq(inboundBankCredits.provider, "MARIBANK"),
        eq(inboundBankCredits.referenceNo, normalizedRef)
      )
    )
    .for("update")
    .limit(1);
  const credit = creditRows[0];

  if (!credit) {
    throw new HttpError(
      404,
      "No MariBank transfer email received for that reference number yet. Please wait 1–2 minutes and try again."
    );
  }

  if (credit.status === "MATCHED") {
    if (credit.matchedDonationId === donation.id) {
      const confirmed = await confirmPaidDonation(tx, {
        donationId: donation.id,
        originNode: input.originNode,
      });
      if (confirmed.outcome === "confirmed" || confirmed.outcome === "already_confirmed") {
        return {
          trackingCode: confirmed.trackingCode,
          status: "CONFIRMED",
          orNumber: confirmed.orNumber,
          settledAmountCentavos: confirmed.settledAmountCentavos,
          amountAdjusted: confirmed.amountAdjusted,
          receiptPdfUrl: `/api/public/track/${encodeURIComponent(confirmed.trackingCode)}/receipt.pdf`,
        };
      }
    }
    throw new HttpError(409, "That reference number has already been claimed by another transaction.");
  }

  if (credit.status !== "UNMATCHED") {
    throw new HttpError(409, "That transfer reference is not eligible for automatic claim.");
  }

  const [confirmedWithRef] = await tx
    .select({ id: donations.id })
    .from(donations)
    .where(
      and(
        eq(donations.status, "CONFIRMED"),
        sql`upper(regexp_replace(coalesce(${donations.externalPaymentRef}, ''), '[[:space:]]+', '', 'g')) = ${normalizedRef}`
      )
    )
    .limit(1);
  if (confirmedWithRef && confirmedWithRef.id !== donation.id) {
    throw new HttpError(409, "That reference number has already been claimed by another transaction.");
  }

  const now = new Date();
  const earliestAllowed = new Date(donation.createdAt.getTime() - 24 * 60 * 60_000);
  const latestAllowed = new Date(now.getTime() + 10 * 60_000);
  if (credit.transactionAt < earliestAllowed || credit.transactionAt > latestAllowed) {
    throw new HttpError(
      409,
      "That transfer timestamp does not fall within the valid window for this transaction."
    );
  }

  await tx
    .update(inboundBankCredits)
    .set({
      status: "MATCHED",
      matchedDonationId: donation.id,
      matchedAt: now,
      matchMethod: "REFERENCE_CLAIM",
    })
    .where(eq(inboundBankCredits.id, credit.id));

  const confirmed = await confirmPaidDonation(tx, {
    donationId: donation.id,
    externalPaymentRef: credit.referenceNo,
    actualAmountCentavos: credit.amountCentavos,
    paymentMethod: "QRPH",
    paidAt: credit.transactionAt,
    allowExpired: true,
    matchNote: `Self-service reference claim (${credit.referenceNo})`,
    originNode: input.originNode,
  });

  if (confirmed.outcome !== "confirmed" && confirmed.outcome !== "already_confirmed") {
    throw new HttpError(409, "Unable to confirm this transaction right now.");
  }

  return {
    trackingCode: confirmed.trackingCode,
    status: "CONFIRMED",
    orNumber: confirmed.orNumber,
    settledAmountCentavos: confirmed.settledAmountCentavos,
    amountAdjusted: confirmed.amountAdjusted,
    receiptPdfUrl: `/api/public/track/${encodeURIComponent(confirmed.trackingCode)}/receipt.pdf`,
  };
}

export async function createWalkInMassStipendReceipt(
  tx: DbTx,
  input: {
    donationId: string;
    trackingCode: string;
    donorName: string;
    donorEmail: string | null;
    amountCentavos: number;
    staffUserId: string;
    originNode: NodeOrigin;
    now: Date;
  }
) {
  const [stipendFund] = await tx
    .select()
    .from(funds)
    .where(and(eq(funds.code, "STIPEND"), eq(funds.isActive, true)))
    .limit(1);
  if (!stipendFund) {
    throw new HttpError(409, "Mass stipend fund (STIPEND) is missing or inactive");
  }

  const donationRow = {
    id: input.donationId,
    trackingCode: input.trackingCode,
    fundId: stipendFund.id,
    pledgeId: null,
    parishionerId: null,
    donorName: input.donorName,
    donorEmail: input.donorEmail,
    donorPhone: null,
    isAnonymous: false,
    baseAmountCentavos: input.amountCentavos,
    amountCentavos: input.amountCentavos,
    channel: "WALK_IN_CASH",
    status: "CONFIRMED",
    idempotencyKey: null,
    externalPaymentRef: null,
    proofAttachmentId: null,
    verifiedBy: input.staffUserId,
    verifiedAt: input.now,
    expiresAt: null,
    paidAt: input.now,
    notes: "Walk-in Mass Intention Stipend",
    originNode: input.originNode,
    updatedAt: input.now,
    createdAt: input.now,
  };

  await tx.insert(donations).values(donationRow);
  await emitOutboxEvent(tx, {
    entityType: "donations",
    entityId: input.donationId,
    operation: "APPEND",
    originNode: input.originNode,
    payload: {
      ...donationRow,
      verifiedAt: input.now.toISOString(),
      paidAt: input.now.toISOString(),
      updatedAt: input.now.toISOString(),
      createdAt: input.now.toISOString(),
    },
  });

  const receipt = await issueOfficialReceipt(tx, {
    sourceType: "DONATION",
    sourceId: input.donationId,
    fundId: stipendFund.id,
    payerName: input.donorName,
    amountCentavos: input.amountCentavos,
    paymentMethod: "CASH",
    issuedBy: input.staffUserId,
    originNode: input.originNode,
  });

  await postLedgerEntry(tx, {
    entryType: "INCOME",
    category: "DONATION",
    fundId: stipendFund.id,
    paymentChannel: "WALK_IN_CASH",
    amountCentavos: input.amountCentavos,
    referenceType: "OFFICIAL_RECEIPT",
    referenceId: receipt.id,
    description: `Walk-in Mass stipend ${receipt.orNumber} (${input.donorName})`,
    recordedBy: input.staffUserId,
    originNode: input.originNode,
  });

  return { donationRow, receipt };
}
