import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { staffUsers } from "@/db/schema/auth";
import { donations, funds, inboundBankCredits, officialReceipts } from "@/db/schema/finance";
import { notificationOutbox } from "@/db/schema/documents-notifications";
import { massIntentions } from "@/db/schema/masses";
import { hashPassword } from "@/lib/auth/password";
import { voidOfficialReceipt } from "@/lib/finance/voids";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import {
  claimPaymentByReference,
  confirmPaidDonation,
  insertUniqueMariBankDonation,
  MAX_ACTIVE_MARIBANK_SESSIONS_PER_EMAIL,
  reconcileInboundCredit,
} from "@/lib/payments/settlement";
import { withTempDatabase } from "./helpers/temp-db";

const dbUrl = process.env.TEST_CLOUD_DATABASE_URL;

describe.skipIf(!dbUrl)("MariBank Email Reconciliation & Mass Stipend Integration", () => {
  it("allocates unique centavos, reconciles minute-granularity MariBank credits, confirms Mass intentions, supports self-service claim, and cascades receipt voids", async () => {
    await withTempDatabase(dbUrl!, "maribank_payments", async ({ db }) => {
      const genFundId = uuidv7();
      const stipendFundId = uuidv7();
      const staffId = uuidv7();
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 30 * 60_000);

      await db.insert(funds).values([
        { id: genFundId, code: "GEN", name: "General Parish Fund", originNode: "cloud" },
        { id: stipendFundId, code: "STIPEND", name: "Mass Stipends", originNode: "cloud" },
      ]);
      await db.insert(staffUsers).values({
        id: staffId,
        email: `treasurer-${Date.now()}@spbp.local`,
        fullName: "Parish Treasurer",
        passwordHash: await hashPassword("secret123"),
        role: "TREASURER_FINANCE",
        originNode: "cloud",
      });

      // 1. Allocate two concurrent unique centavo amounts for same base PHP 500
      const d1 = await db.transaction((tx) =>
        insertUniqueMariBankDonation(tx, {
          id: uuidv7(),
          trackingCode: generateTrackingCode(),
          fundId: genFundId,
          donorName: "Donor One",
          donorEmail: "donor1@example.com",
          baseAmountCentavos: 50000,
          originNode: "cloud",
          expiresAt,
          now,
        })
      );
      const d2 = await db.transaction((tx) =>
        insertUniqueMariBankDonation(tx, {
          id: uuidv7(),
          trackingCode: generateTrackingCode(),
          fundId: genFundId,
          donorName: "Donor Two",
          baseAmountCentavos: 50000,
          originNode: "cloud",
          expiresAt,
          now,
        })
      );
      expect(d1.amountCentavos).not.toBe(d2.amountCentavos);
      expect(d1.amountCentavos).toBeGreaterThan(50000);

      // 2. Paid Mass intention linked to a MariBank donation + minute-granularity credit match
      const massTrackingCode = generateTrackingCode();
      const massDonation = await db.transaction((tx) =>
        insertUniqueMariBankDonation(tx, {
          id: uuidv7(),
          trackingCode: generateTrackingCode("STIP"),
          fundId: stipendFundId,
          donorName: "Elena Reyes",
          donorEmail: "elena@example.com",
          baseAmountCentavos: 20000,
          originNode: "cloud",
          expiresAt,
          now,
        })
      );
      const intentionId = uuidv7();
      await db.insert(massIntentions).values({
        id: intentionId,
        trackingCode: massTrackingCode,
        targetMassDate: "2028-07-09",
        targetMassTime: "09:00:00",
        intentionType: "THANKSGIVING",
        offeredFor: "Family thanksgiving",
        requestedByName: "Elena Reyes",
        requestedByEmail: "elena@example.com",
        stipendCentavos: massDonation.amountCentavos,
        paymentStatus: "PENDING_PAYMENT",
        donationId: massDonation.id,
        status: "AWAITING_PAYMENT",
        originNode: "cloud",
      });

      // Minute-truncated timestamp (e.g. 45s earlier than createdAt, within 2m slack)
      const minuteTruncatedTxAt = new Date(now.getTime() - 45_000);
      const creditId = uuidv7();
      await db.insert(inboundBankCredits).values({
        id: creditId,
        provider: "MARIBANK",
        referenceNo: "BC5500000000000001",
        emailMessageId: `msg-${uuidv7()}`,
        amountCentavos: massDonation.amountCentavos,
        sourceBank: "GCash",
        accountLast4: "2400",
        transactionAt: minuteTruncatedTxAt,
        status: "UNMATCHED",
        expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60_000),
      });

      const matchRes = await db.transaction((tx) => reconcileInboundCredit(tx, creditId, "cloud"));
      expect(matchRes.matched).toBe(true);
      expect(matchRes.trackingCode).toBe(massTrackingCode);

      const [confirmedIntention] = await db
        .select()
        .from(massIntentions)
        .where(eq(massIntentions.id, intentionId));
      expect(confirmedIntention.status).toBe("CONFIRMED");
      expect(confirmedIntention.paymentStatus).toBe("PAID");

      const [notif] = await db
        .select()
        .from(notificationOutbox)
        .where(eq(notificationOutbox.recipient, "elena@example.com"));
      expect((notif.templateVars as { trackingCode?: string }).trackingCode).toBe(massTrackingCode);

      // 3. Flagged intention routes to PENDING_REVIEW while recording PAID + OR
      const flaggedDonation = await db.transaction((tx) =>
        insertUniqueMariBankDonation(tx, {
          id: uuidv7(),
          trackingCode: generateTrackingCode("STIP"),
          fundId: stipendFundId,
          donorName: "Spam Tester",
          baseAmountCentavos: 10000,
          originNode: "cloud",
          expiresAt,
          now,
        })
      );
      const flaggedIntentionId = uuidv7();
      await db.insert(massIntentions).values({
        id: flaggedIntentionId,
        trackingCode: generateTrackingCode(),
        targetMassDate: "2028-07-09",
        targetMassTime: "09:00:00",
        intentionType: "PETITION",
        offeredFor: "Check https://spam.example.com",
        requestedByName: "Spam Tester",
        stipendCentavos: flaggedDonation.amountCentavos,
        paymentStatus: "PENDING_PAYMENT",
        donationId: flaggedDonation.id,
        status: "AWAITING_PAYMENT",
        originNode: "cloud",
      });
      await db.transaction((tx) =>
        confirmPaidDonation(tx, { donationId: flaggedDonation.id, paymentMethod: "QRPH" })
      );
      const [flaggedRow] = await db
        .select()
        .from(massIntentions)
        .where(eq(massIntentions.id, flaggedIntentionId));
      expect(flaggedRow.paymentStatus).toBe("PAID");
      expect(flaggedRow.status).toBe("PENDING_REVIEW");

      // 4. Self-service reference claim adjusts amount to bank's real centavos & blocks duplicate claim
      const flatCreditId = uuidv7();
      await db.insert(inboundBankCredits).values({
        id: flatCreditId,
        provider: "MARIBANK",
        referenceNo: "BCFLAT50000",
        emailMessageId: `msg-${uuidv7()}`,
        amountCentavos: 50000,
        sourceBank: "MariBank",
        accountLast4: "2400",
        transactionAt: now,
        status: "UNMATCHED",
        expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60_000),
      });

      const claimed = await db.transaction((tx) =>
        claimPaymentByReference(tx, {
          trackingCode: d1.trackingCode,
          referenceNo: "bcflat50000",
          originNode: "cloud",
        })
      );
      expect(claimed.settledAmountCentavos).toBe(50000);
      expect(claimed.amountAdjusted).toBe(true);
      expect(claimed.orNumber).toMatch(/^WEB-/);

      await expect(
        db.transaction((tx) =>
          claimPaymentByReference(tx, {
            trackingCode: d2.trackingCode,
            referenceNo: "BCFLAT50000",
            originNode: "cloud",
          })
        )
      ).rejects.toThrow();

      // 5. Voiding receipt cascades to linked Mass intention and prevents resurrection
      const [massOr] = await db
        .select()
        .from(officialReceipts)
        .where(eq(officialReceipts.sourceId, massDonation.id));
      await db.transaction((tx) =>
        voidOfficialReceipt(tx, {
          officialReceiptId: massOr.id,
          voidedBy: staffId,
          actorRole: "TREASURER_FINANCE",
          reason: "Bank reversal test",
          originNode: "cloud",
        })
      );

      const [voidedIntention] = await db
        .select()
        .from(massIntentions)
        .where(eq(massIntentions.id, intentionId));
      expect(voidedIntention.paymentStatus).toBe("VOIDED");
      expect(voidedIntention.status).toBe("CANCELLED");

      const resurrect = await db.transaction((tx) =>
        confirmPaidDonation(tx, { donationId: massDonation.id })
      );
      expect(resurrect).toEqual({ outcome: "blocked", reason: "VOIDED" });

      // 6. Recently-expired MariBank centavo slot stays on 15-minute cooldown; ambiguous overlap stays UNMATCHED
      const cooldownExpiresAt = new Date(now.getTime() - 60_000);
      const recentExpiredId = uuidv7();
      await db.insert(donations).values({
        id: recentExpiredId,
        trackingCode: generateTrackingCode(),
        fundId: genFundId,
        donorName: "Recently Expired Donor",
        baseAmountCentavos: 70000,
        amountCentavos: 70042,
        channel: "MARIBANK_QRPH",
        status: "EXPIRED",
        expiresAt: cooldownExpiresAt,
        originNode: "cloud",
        createdAt: new Date(now.getTime() - 31 * 60_000),
      });

      const nextSession = await db.transaction((tx) =>
        insertUniqueMariBankDonation(tx, {
          id: uuidv7(),
          trackingCode: generateTrackingCode(),
          fundId: genFundId,
          donorName: "Next Donor",
          baseAmountCentavos: 70000,
          originNode: "cloud",
          expiresAt: new Date(now.getTime() + 30 * 60_000),
          now,
        })
      );
      expect(nextSession.amountCentavos).not.toBe(70042);

      // Conflicting active + recently-expired rows with same amount => ambiguous, stays UNMATCHED
      const forcedActiveId = uuidv7();
      await db.insert(donations).values({
        id: forcedActiveId,
        trackingCode: generateTrackingCode(),
        fundId: genFundId,
        donorName: "Forced Overlap Donor",
        baseAmountCentavos: 70000,
        amountCentavos: 70042,
        channel: "MARIBANK_QRPH",
        status: "PENDING_PAYMENT",
        expiresAt: new Date(now.getTime() + 30 * 60_000),
        originNode: "cloud",
        createdAt: now,
      });
      const overlapCreditId = uuidv7();
      await db.insert(inboundBankCredits).values({
        id: overlapCreditId,
        provider: "MARIBANK",
        referenceNo: "BCOVERLAP70042",
        emailMessageId: `msg-${uuidv7()}`,
        amountCentavos: 70042,
        sourceBank: "MariBank",
        accountLast4: "2400",
        transactionAt: new Date(now.getTime() - 90_000),
        status: "UNMATCHED",
        expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60_000),
      });
      const overlapRes = await db.transaction((tx) => reconcileInboundCredit(tx, overlapCreditId, "cloud"));
      expect(overlapRes.matched).toBe(false);

      // 7. Arriving bank credit matching an already-CONFIRMED donation reference is consumed and blocked from re-claim
      const manualConfirmedId = uuidv7();
      await db.insert(donations).values({
        id: manualConfirmedId,
        trackingCode: generateTrackingCode(),
        fundId: genFundId,
        donorName: "Manual Verified Donor",
        amountCentavos: 88000,
        channel: "MANUAL_BANK_TRANSFER",
        status: "CONFIRMED",
        externalPaymentRef: "MBMANUALREF88",
        originNode: "cloud",
      });
      const lateCreditId = uuidv7();
      await db.insert(inboundBankCredits).values({
        id: lateCreditId,
        provider: "MARIBANK",
        referenceNo: "MBMANUALREF88",
        emailMessageId: `msg-${uuidv7()}`,
        amountCentavos: 88000,
        sourceBank: "MariBank",
        accountLast4: "2400",
        transactionAt: now,
        status: "UNMATCHED",
        expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60_000),
      });
      const consumedRes = await db.transaction((tx) => reconcileInboundCredit(tx, lateCreditId, "cloud"));
      expect(consumedRes.matched).toBe(true);
      expect(consumedRes.donationId).toBe(manualConfirmedId);

      await expect(
        db.transaction((tx) =>
          claimPaymentByReference(tx, {
            trackingCode: forcedActiveId ? nextSession.trackingCode : "",
            referenceNo: "MBMANUALREF88",
            originNode: "cloud",
          })
        )
      ).rejects.toThrow();

      // 8. Caps concurrent active MariBank sessions per donorEmail to MAX_ACTIVE_MARIBANK_SESSIONS_PER_EMAIL
      for (let i = 0; i < MAX_ACTIVE_MARIBANK_SESSIONS_PER_EMAIL; i++) {
        await db.transaction((tx) =>
          insertUniqueMariBankDonation(tx, {
            id: uuidv7(),
            trackingCode: generateTrackingCode(),
            fundId: genFundId,
            donorName: "Quota Tester",
            donorEmail: "quota@example.com",
            baseAmountCentavos: 15000 + i * 100,
            originNode: "cloud",
            expiresAt: new Date(now.getTime() + 30 * 60_000),
            now,
          })
        );
      }
      await expect(
        db.transaction((tx) =>
          insertUniqueMariBankDonation(tx, {
            id: uuidv7(),
            trackingCode: generateTrackingCode(),
            fundId: genFundId,
            donorName: "Quota Tester",
            donorEmail: "QUOTA@example.com",
            baseAmountCentavos: 19900,
            originNode: "cloud",
            expiresAt: new Date(now.getTime() + 30 * 60_000),
            now,
          })
        )
      ).rejects.toThrow(/pending payment sessions/i);
    });
  });
});
