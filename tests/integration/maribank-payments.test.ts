import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { staffUsers } from "@/db/schema/auth";
import { funds, inboundBankCredits, officialReceipts } from "@/db/schema/finance";
import { notificationOutbox } from "@/db/schema/documents-notifications";
import { massIntentions } from "@/db/schema/masses";
import { hashPassword } from "@/lib/auth/password";
import { voidOfficialReceipt } from "@/lib/finance/voids";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import {
  claimPaymentByReference,
  confirmPaidDonation,
  insertUniqueMariBankDonation,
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
    });
  });
});
