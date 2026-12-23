import fs from "node:fs";
import path from "node:path";
import { runParishDbMirror } from "@/lib/office/mirror";

function parseEnvFile(filename: string): Record<string, string> {
  const full = path.join(process.cwd(), filename);
  if (!fs.existsSync(full)) return {};
  const result: Record<string, string> = {};
  const raw = fs.readFileSync(full, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx <= 0) continue;
    const key = trimmed.slice(0, idx).trim();
    let val = trimmed.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

async function main() {
  const officeEnv = parseEnvFile(".env.local-office");
  const cloudEnv = parseEnvFile(".env.local");

  const dryRun = process.argv.includes("--dry-run");
  const useLocalPg = process.argv.includes("--local-pg");

  const parishDbUrl = process.env.PARISHDB_URL || officeEnv.PARISHDB_URL;
  const targetPgUrl =
    process.env.MIRROR_TARGET_DATABASE_URL ||
    officeEnv.MIRROR_TARGET_DATABASE_URL ||
    (useLocalPg ? process.env.DATABASE_URL || officeEnv.DATABASE_URL : cloudEnv.DATABASE_URL);

  if (!parishDbUrl) {
    console.error("Missing PARISHDB_URL (e.g. mysql://root@127.0.0.1:3306/parishdb)");
    process.exit(1);
  }
  if (!targetPgUrl) {
    console.error(
      "Missing MIRROR_TARGET_DATABASE_URL (or .env.local DATABASE_URL for Neon Cloud; pass --local-pg to target local Postgres)."
    );
    process.exit(1);
  }

  const summary = await runParishDbMirror({ parishDbUrl, targetPgUrl, dryRun });
  console.log(JSON.stringify(summary));
}

main().catch((err) => {
  console.error("Mirror failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
