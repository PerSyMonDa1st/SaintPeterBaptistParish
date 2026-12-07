import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { getEnv } from "@/lib/env";

export async function runMigrations(
  connectionString = getEnv().DATABASE_URL_UNPOOLED ?? getEnv().DATABASE_URL
): Promise<string[]> {
  const pool = new Pool({ connectionString });
  pool.on("error", () => {});
  const client = await pool.connect();
  const applied: string[] = [];
  let lockAcquired = false;
  try {
    await client.query("SELECT pg_advisory_lock(hashtext('spbp_migrations_lock'))");
    lockAcquired = true;

    await client.query(`
      CREATE TABLE IF NOT EXISTS _spbp_migrations (
        filename VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    const migrationsDir = path.resolve(process.cwd(), "src/db/migrations");
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const existing = await client.query("SELECT 1 FROM _spbp_migrations WHERE filename = $1", [file]);
      if (existing.rowCount && existing.rowCount > 0) continue;

      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO _spbp_migrations (filename) VALUES ($1)", [file]);
        await client.query("COMMIT");
        applied.push(file);
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }
    return applied;
  } finally {
    if (lockAcquired) {
      await client.query("SELECT pg_advisory_unlock(hashtext('spbp_migrations_lock'))").catch(() => undefined);
    }
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  runMigrations()
    .then((applied) => {
      console.log(applied.length ? `Applied migrations: ${applied.join(", ")}` : "All migrations up to date.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Migration failed:", err);
      process.exit(1);
    });
}
