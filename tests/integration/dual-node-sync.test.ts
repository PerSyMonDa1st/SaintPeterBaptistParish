import { eq } from "drizzle-orm";
import { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { createDbFromUrl } from "@/db";
import { runMigrations } from "@/db/migrate";
import { staffUsers } from "@/db/schema/auth";
import { donations, funds, officialReceipts } from "@/db/schema/finance";
import { syncOutbox } from "@/db/schema/sync";
import { hashPassword } from "@/lib/auth/password";
import { issueOfficialReceipt } from "@/lib/finance/receipts";
import { generateTrackingCode, uuidv7 } from "@/lib/ids";
import { runDualDbSyncCycle } from "@/lib/sync/engine";
import { emitOutboxEvent } from "@/lib/sync/outbox";

const cloudUrl = process.env.TEST_CLOUD_DATABASE_URL;
const localUrl = process.env.TEST_LOCAL_DATABASE_URL;

function withDbName(rawUrl: string, dbName: string): string {
  const parsed = new URL(rawUrl);
  parsed.pathname = `/${dbName}`;
  return parsed.toString();
}

describe.skipIf(!cloudUrl || !localUrl)("US2 Dual-Node Offline Sync Replay", () => {
  it("converges local and cloud DBs idempotently with zero OR collisions or echo loops", async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const tempCloudDb = `spbp_sync_cloud_${suffix}`;
    const tempLocalDb = `spbp_sync_local_${suffix}`;
    const cloudAdminPool = new Pool({ connectionString: withDbName(cloudUrl!, "postgres") });
    const localAdminPool = new Pool({ connectionString: withDbName(localUrl!, "postgres") });

    await cloudAdminPool.query(`CREATE DATABASE "${tempCloudDb}"`);
    await localAdminPool.query(`CREATE DATABASE "${tempLocalDb}"`);

    const tempCloudUrl = withDbName(cloudUrl!, tempCloudDb);
    const tempLocalUrl = withDbName(localUrl!, tempLocalDb);

    await runMigrations(tempCloudUrl);
    await runMigrations(tempLocalUrl);
    const cloud = createDbFromUrl(tempCloudUrl);
    const local = createDbFromUrl(tempLocalUrl);

    try {
      const fundId = uuidv7();
      const staffId = uuidv7();
      const passwordHash = await hashPassword("sync-test-pass");
      const now = new Date();

      // Seed shared fund & staff on cloud, then pull to local
      await cloud.db.transaction(async (tx) => {
        const f = {
          id: fundId,
          code: `SF${Date.now().toString().slice(-6)}`,
          name: "Sync Test Fund",
          isPublicGivingEnabled: true,
          isActive: true,
          originNode: "cloud" as const,
          updatedAt: now,
        };
        await tx.insert(funds).values(f);
        await emitOutboxEvent(tx, {
          entityType: "funds",
          entityId: fundId,
          operation: "UPSERT",
          originNode: "cloud",
          payload: { ...f, updatedAt: now.toISOString() },
        });

        const u = {
          id: staffId,
          email: `sync-${Date.now()}@spbp.local`,
          fullName: "Sync Cashier",
          passwordHash,
          role: "SECRETARY_STAFF" as const,
          originNode: "cloud" as const,
          updatedAt: now,
          createdAt: now,
        };
        await tx.insert(staffUsers).values(u);
        await emitOutboxEvent(tx, {
          entityType: "staff_users",
          entityId: staffId,
          operation: "UPSERT",
          originNode: "cloud",
          payload: { ...u, updatedAt: now.toISOString(), createdAt: now.toISOString() },
        });
      });

      await runDualDbSyncCycle(local.db, cloud.db);

      // Simulate offline: create LOC- receipt on local & WEB- receipt on cloud simultaneously
      const localDonationId = uuidv7();
      const cloudDonationId = uuidv7();

      await local.db.transaction(async (tx) => {
        const d = {
          id: localDonationId,
          trackingCode: generateTrackingCode(),
          fundId,
          donorName: "Offline Walk-In",
          amountCentavos: 20000,
          channel: "WALK_IN_CASH",
          status: "CONFIRMED",
          originNode: "local" as const,
          updatedAt: now,
          createdAt: now,
        };
        await tx.insert(donations).values(d);
        await emitOutboxEvent(tx, {
          entityType: "donations",
          entityId: localDonationId,
          operation: "APPEND",
          originNode: "local",
          payload: { ...d, updatedAt: now.toISOString(), createdAt: now.toISOString() },
        });
        await issueOfficialReceipt(tx, {
          sourceType: "DONATION",
          sourceId: localDonationId,
          fundId,
          payerName: "Offline Walk-In",
          amountCentavos: 20000,
          paymentMethod: "CASH",
          issuedBy: staffId,
          originNode: "local",
        });
      });

      await cloud.db.transaction(async (tx) => {
        const d = {
          id: cloudDonationId,
          trackingCode: generateTrackingCode(),
          fundId,
          donorName: "Online Donor",
          amountCentavos: 30000,
          channel: "PAYMONGO_GCASH",
          status: "CONFIRMED",
          originNode: "cloud" as const,
          updatedAt: now,
          createdAt: now,
        };
        await tx.insert(donations).values(d);
        await emitOutboxEvent(tx, {
          entityType: "donations",
          entityId: cloudDonationId,
          operation: "APPEND",
          originNode: "cloud",
          payload: { ...d, updatedAt: now.toISOString(), createdAt: now.toISOString() },
        });
        await issueOfficialReceipt(tx, {
          sourceType: "DONATION",
          sourceId: cloudDonationId,
          fundId,
          payerName: "Online Donor",
          amountCentavos: 30000,
          paymentMethod: "GCASH",
          issuedBy: null,
          originNode: "cloud",
        });
      });

      const cycle1 = await runDualDbSyncCycle(local.db, cloud.db);
      expect(cycle1.pushed).toBeGreaterThanOrEqual(2);
      expect(cycle1.pulled).toBeGreaterThanOrEqual(2);

      // Second cycle must produce 0 pushed / 0 pulled (no echo loops)
      const outboxBefore = await local.db.select().from(syncOutbox);
      const cycle2 = await runDualDbSyncCycle(local.db, cloud.db);
      const outboxAfter = await local.db.select().from(syncOutbox);
      expect(cycle2.pushed).toBe(0);
      expect(cycle2.pulled).toBe(0);
      expect(outboxAfter.length).toBe(outboxBefore.length);

      const localOrs = await local.db
        .select()
        .from(officialReceipts)
        .where(eq(officialReceipts.fundId, fundId));
      const cloudOrs = await cloud.db
        .select()
        .from(officialReceipts)
        .where(eq(officialReceipts.fundId, fundId));
      expect(localOrs).toHaveLength(2);
      expect(cloudOrs).toHaveLength(2);

      // Concurrent PATCH on local + DELETE on cloud must not resurrect deleted staff_users row
      const tempStaffId = uuidv7();
      const t0 = new Date();
      const t1 = new Date(t0.getTime() + 1000);
      const t2 = new Date(t0.getTime() + 2000);
      await cloud.db.transaction(async (tx) => {
        const tempUser = {
          id: tempStaffId,
          email: `temp-${Date.now()}@spbp.local`,
          fullName: "Temp Staff",
          passwordHash,
          role: "MINISTRY_LEAD" as const,
          originNode: "cloud" as const,
          updatedAt: t0,
          createdAt: t0,
        };
        await tx.insert(staffUsers).values(tempUser);
        await emitOutboxEvent(tx, {
          entityType: "staff_users",
          entityId: tempStaffId,
          operation: "UPSERT",
          originNode: "cloud",
          payload: { ...tempUser, updatedAt: t0.toISOString(), createdAt: t0.toISOString() },
        });
      });
      await runDualDbSyncCycle(local.db, cloud.db);

      await local.db.transaction(async (tx) => {
        await tx
          .update(staffUsers)
          .set({ fullName: "Temp Staff Edited", updatedAt: t1 })
          .where(eq(staffUsers.id, tempStaffId));
        await emitOutboxEvent(tx, {
          entityType: "staff_users",
          entityId: tempStaffId,
          operation: "UPSERT",
          originNode: "local",
          payload: {
            id: tempStaffId,
            email: `temp-${Date.now()}@spbp.local`,
            fullName: "Temp Staff Edited",
            passwordHash,
            role: "MINISTRY_LEAD",
            isActive: true,
            updatedAt: t1.toISOString(),
            createdAt: t0.toISOString(),
          },
        });
      });

      await cloud.db.transaction(async (tx) => {
        await tx.delete(staffUsers).where(eq(staffUsers.id, tempStaffId));
        await emitOutboxEvent(tx, {
          entityType: "staff_users",
          entityId: tempStaffId,
          operation: "UPSERT",
          originNode: "cloud",
          payload: { id: tempStaffId, _deleted: true, updatedAt: t2.toISOString() },
        });
      });

      await runDualDbSyncCycle(local.db, cloud.db);
      expect(await cloud.db.select().from(staffUsers).where(eq(staffUsers.id, tempStaffId))).toHaveLength(0);
      expect(await local.db.select().from(staffUsers).where(eq(staffUsers.id, tempStaffId))).toHaveLength(0);
    } finally {
      await cloud.pool.end();
      await local.pool.end();
      await cloudAdminPool.query(`DROP DATABASE IF EXISTS "${tempCloudDb}" WITH (FORCE)`).catch(() => undefined);
      await localAdminPool.query(`DROP DATABASE IF EXISTS "${tempLocalDb}" WITH (FORCE)`).catch(() => undefined);
      await cloudAdminPool.end();
      await localAdminPool.end();
    }
  });
});
