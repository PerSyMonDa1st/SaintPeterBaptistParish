import { Pool } from "pg";
import { createDbFromUrl, type AppDb } from "@/db";
import { runMigrations } from "@/db/migrate";

function withDbName(rawUrl: string, dbName: string): string {
  const parsed = new URL(rawUrl);
  parsed.pathname = `/${dbName}`;
  return parsed.toString();
}

/**
 * Provisions an isolated, migrated temporary PostgreSQL database for an integration test
 * and drops it afterwards so tests never pollute shared dev/QA databases.
 */
export async function withTempDatabase<T>(
  baseUrl: string,
  prefix: string,
  fn: (ctx: { db: AppDb; pool: Pool; url: string }) => Promise<T>
): Promise<T> {
  const safePrefix = prefix.toLowerCase().replace(/[^a-z0-9_]+/g, "_").slice(0, 20) || "int";
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const tempDbName = `spbp_test_${safePrefix}_${suffix}`;
  const adminPool = new Pool({ connectionString: withDbName(baseUrl, "postgres") });

  await adminPool.query(`CREATE DATABASE "${tempDbName}"`);
  const tempUrl = withDbName(baseUrl, tempDbName);

  try {
    await runMigrations(tempUrl);
    const { pool, db } = createDbFromUrl(tempUrl);
    try {
      return await fn({ db, pool, url: tempUrl });
    } finally {
      await pool.end();
    }
  } finally {
    await adminPool.query(`DROP DATABASE IF EXISTS "${tempDbName}" WITH (FORCE)`).catch(() => undefined);
    await adminPool.end();
  }
}
