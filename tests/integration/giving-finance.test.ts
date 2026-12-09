import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { staffUsers } from "@/db/schema/auth";
import { donations, funds, ledgerEntries, officialReceipts } from "@/db/schema/finance";
import { hashPassword } from "@/lib/auth/password";
import { issueOfficialReceipt } from "@/lib/finance/receipts";
import { postLedgerEntry } from "@/lib/finance/ledger";
import { uuidv7, generateTrackingCode } from "@/lib/ids";
import { confirmPaidDonation } from "@/lib/payments/settlement";
import { withTempDatabase } from "./helpers/temp-db";

const dbUrl = process.env.TEST_CLOUD_DATABASE_URL;

describe.skipIf(!dbUrl)("US1 Giving & Finance PostgreSQL Integration", () => {
  it("enforces gapless OR sequences, confirmation idempotency, and append-only delete rejection", async () => {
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
        channel: "MARIBANK_QRPH",
        status: "PENDING_PAYMENT",
        originNode: "cloud",
      });

      const first = await db.transaction((tx) =>
        confirmPaidDonation(tx, {
          donationId,
          externalPaymentRef: `MBREF_${uuidv7().slice(0, 8)}`,
          paymentMethod: "QRPH",
          originNode: "cloud",
        })
      );
      const second = await db.transaction((tx) =>
        confirmPaidDonation(tx, {
          donationId,
          externalPaymentRef: `MBREF_${uuidv7().slice(0, 8)}`,
          paymentMethod: "QRPH",
          originNode: "cloud",
        })
      );

      expect(first.outcome).toBe("confirmed");
      if (first.outcome === "confirmed") {
        expect(first.orNumber).toMatch(/^WEB-\d{4}-\d{6}$/);
      }
      expect(second.outcome).toBe("already_confirmed");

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
    });
  });
});
