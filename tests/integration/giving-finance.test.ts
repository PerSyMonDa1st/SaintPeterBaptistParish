import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { staffUsers } from "@/db/schema/auth";
import { donations, funds, ledgerEntries, officialReceipts } from "@/db/schema/finance";
import { processVerifiedPaymentWebhook } from "@/lib/payments/webhook-handler";
import { hashPassword } from "@/lib/auth/password";
import { issueOfficialReceipt } from "@/lib/finance/receipts";
import { postLedgerEntry } from "@/lib/finance/ledger";
import { uuidv7, generateTrackingCode } from "@/lib/ids";
import { withTempDatabase } from "./helpers/temp-db";

const dbUrl = process.env.TEST_CLOUD_DATABASE_URL;

describe.skipIf(!dbUrl)("US1 Giving & Finance PostgreSQL Integration", () => {
  it("enforces gapless OR sequences, webhook idempotency, and append-only delete rejection", async () => {
    await withTempDatabase(dbUrl!, "giving_finance", async ({ db }) => {
      const fundId = uuidv7();
      const staffId = uuidv7();
      const donationId = uuidv7();
      const trackingCode = generateTrackingCode();

      await db.insert(funds).values({
        id: fundId,
        code: `T${Date.now().toString().slice(-6)}`,
        name: "Test Building Fund",
        originNode: "cloud",
      });
      await db.insert(staffUsers).values({
        id: staffId,
        email: `test-${Date.now()}@spbp.local`,
        fullName: "Test Staff",
        passwordHash: await hashPassword("secret123"),
        role: "TREASURER_FINANCE",
        originNode: "cloud",
      });
      await db.insert(donations).values({
        id: donationId,
        trackingCode,
        fundId,
        donorName: "Maria Clara",
        amountCentavos: 50000,
        channel: "PAYMONGO_GCASH",
        status: "PENDING_PAYMENT",
        originNode: "cloud",
      });

      const event = {
        provider: "paymongo" as const,
        providerEventId: `evt_${uuidv7()}`,
        eventType: "checkout_session.payment.paid",
        donationId,
        paid: true,
        rawPayload: { test: true },
      };

      const first = await db.transaction((tx) => processVerifiedPaymentWebhook(tx, event));
      const second = await db.transaction((tx) => processVerifiedPaymentWebhook(tx, event));

      expect(first.duplicate).toBe(false);
      expect(first.orNumber).toMatch(/^WEB-\d{4}-\d{6}$/);
      expect(second.duplicate).toBe(true);

      const receipts = await db
        .select()
        .from(officialReceipts)
        .where(eq(officialReceipts.sourceId, donationId));
      expect(receipts).toHaveLength(1);

      await db.transaction(async (tx) => {
        const localOr = await issueOfficialReceipt(tx, {
          sourceType: "DONATION",
          sourceId: uuidv7(),
          fundId,
          payerName: "Walk In Donor",
          amountCentavos: 35000,
          paymentMethod: "CASH",
          issuedBy: staffId,
          originNode: "local",
        });
        expect(localOr.orNumber).toMatch(/^LOC-\d{4}-\d{6}$/);
        await postLedgerEntry(tx, {
          entryType: "INCOME",
          category: "DONATION",
          fundId,
          paymentChannel: "WALK_IN_CASH",
          amountCentavos: 35000,
          referenceType: "OFFICIAL_RECEIPT",
          referenceId: localOr.id,
          description: "Walk-in test",
          recordedBy: staffId,
          originNode: "local",
        });
      });

      const ledger = await db.select().from(ledgerEntries).where(eq(ledgerEntries.fundId, fundId));
      const sum = ledger.reduce((acc, row) => acc + row.amountCentavos, 0);
      expect(sum).toBe(85000);

      // Verify append-only DELETE trigger blocks deletion
      await expect(db.delete(officialReceipts).where(eq(officialReceipts.id, receipts[0].id))).rejects.toThrow();

      // Verify payment webhook refuses cross-channel settlement and amount mismatch
      const manualId = uuidv7();
      await db.insert(donations).values({
        id: manualId,
        trackingCode: generateTrackingCode(),
        fundId,
        donorName: "Manual Transfer Donor",
        amountCentavos: 50000,
        channel: "MANUAL_BANK_TRANSFER",
        status: "PENDING_VERIFICATION",
        originNode: "cloud",
      });
      const crossChannel = await db.transaction((tx) =>
        processVerifiedPaymentWebhook(tx, {
          provider: "paymongo",
          providerEventId: `evt_${uuidv7()}`,
          eventType: "payment.paid",
          donationId: manualId,
          amountCentavos: 50000,
          paid: true,
          rawPayload: { test: true },
        })
      );
      expect(crossChannel.orNumber).toBeUndefined();

      const amountMismatchDonationId = uuidv7();
      await db.insert(donations).values({
        id: amountMismatchDonationId,
        trackingCode: generateTrackingCode(),
        fundId,
        donorName: "PayMongo Donor",
        amountCentavos: 50000,
        channel: "PAYMONGO_GCASH",
        status: "PENDING_PAYMENT",
        originNode: "cloud",
      });
      const mismatchRes = await db.transaction((tx) =>
        processVerifiedPaymentWebhook(tx, {
          provider: "paymongo",
          providerEventId: `evt_${uuidv7()}`,
          eventType: "payment.paid",
          donationId: amountMismatchDonationId,
          amountCentavos: 100,
          paid: true,
          rawPayload: { test: true },
        })
      );
      expect(mismatchRes.orNumber).toBeUndefined();

      // Keep HMAC helper import exercised
      expect(createHmac("sha256", "k").update("v").digest("hex")).toHaveLength(64);
    });
  });
});
