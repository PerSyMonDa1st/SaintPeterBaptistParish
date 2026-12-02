import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { auditLogs, staffUsers } from "@/db/schema/auth";
import { funds, ledgerEntries, officialReceipts } from "@/db/schema/finance";
import { hashPassword } from "@/lib/auth/password";
import { hasCapability } from "@/lib/auth/rbac";
import { postLedgerEntry } from "@/lib/finance/ledger";
import { issueOfficialReceipt } from "@/lib/finance/receipts";
import { generateFinancialReport } from "@/lib/finance/reports";
import { voidOfficialReceipt } from "@/lib/finance/voids";
import { uuidv7 } from "@/lib/ids";
import { toPhtDateString } from "@/lib/time";
import { withTempDatabase } from "./helpers/temp-db";

const dbUrl = process.env.TEST_CLOUD_DATABASE_URL;

describe.skipIf(!dbUrl)("US6 Finance Voiding, Reconciliation & RBAC Audit Integration", () => {
  it("voids receipts via append-only reversal, enforces delete protection, and reconciles exact centavos", async () => {
    await withTempDatabase(dbUrl!, "finance_rbac", async ({ db }) => {
      const fundId = uuidv7();
      const treasurerId = uuidv7();
      await db.insert(funds).values({
        id: fundId,
        code: `VF${Date.now().toString().slice(-5)}`,
        name: "Void Test Fund",
        originNode: "local",
      });
      await db.insert(staffUsers).values({
        id: treasurerId,
        email: `treasurer-${Date.now()}@spbp.local`,
        fullName: "Parish Treasurer",
        passwordHash: await hashPassword("treasurer123"),
        role: "TREASURER_FINANCE",
        originNode: "local",
      });

      const receipt = await db.transaction(async (tx) => {
        const or = await issueOfficialReceipt(tx, {
          sourceType: "DONATION",
          sourceId: uuidv7(),
          fundId,
          payerName: "Mistaken Entry",
          amountCentavos: 100000,
          paymentMethod: "CASH",
          issuedBy: treasurerId,
          originNode: "local",
        });
        await postLedgerEntry(tx, {
          entryType: "INCOME",
          category: "DONATION",
          fundId,
          paymentChannel: "WALK_IN_CASH",
          amountCentavos: 100000,
          referenceType: "OFFICIAL_RECEIPT",
          referenceId: or.id,
          description: "Initial donation",
          recordedBy: treasurerId,
          originNode: "local",
        });
        return or;
      });

      await db.transaction((tx) =>
        voidOfficialReceipt(tx, {
          officialReceiptId: receipt.id,
          voidedBy: treasurerId,
          actorRole: "TREASURER_FINANCE",
          reason: "Duplicate cash entry",
          originNode: "local",
        })
      );

      const updatedOr = await db
        .select()
        .from(officialReceipts)
        .where(eq(officialReceipts.id, receipt.id));
      expect(updatedOr[0].status).toBe("VOIDED");

      const today = toPhtDateString();
      const report = await generateFinancialReport(db, {
        fromDate: today,
        toDate: today,
        fundId,
      });
      expect(report.totals.incomeCentavos).toBe(100000);
      expect(report.totals.voidReversalCentavos).toBe(-100000);
      expect(report.totals.netCentavos).toBe(0);

      // Append-only triggers block DELETE
      await expect(db.delete(ledgerEntries).where(eq(ledgerEntries.fundId, fundId))).rejects.toThrow();
      await expect(db.delete(auditLogs).where(eq(auditLogs.entityId, receipt.id))).rejects.toThrow();

      expect(hasCapability("MINISTRY_LEAD", "receipts:void")).toBe(false);
      expect(hasCapability("MINISTRY_LEAD", "finance:reports")).toBe(false);
    });
  });
});
