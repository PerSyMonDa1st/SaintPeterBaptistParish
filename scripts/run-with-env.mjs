import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const [, , profile, sep, ...cmdParts] = process.argv;

if (!profile || !["cloud", "local"].includes(profile) || sep !== "--" || cmdParts.length === 0) {
  console.error("Usage: node scripts/run-with-env.mjs <cloud|local> -- <command> [args...]");
  process.exit(1);
}

const rootDir = process.cwd();
const primaryFile = profile === "cloud" ? ".env.cloud" : ".env.local-office";
const fallbackFile = `${primaryFile}.example`;

const envFile = fs.existsSync(path.join(rootDir, primaryFile))
  ? path.join(rootDir, primaryFile)
  : fs.existsSync(path.join(rootDir, fallbackFile))
    ? path.join(rootDir, fallbackFile)
    : null;

const childEnv = { ...process.env };

if (envFile) {
  const raw = fs.readFileSync(envFile, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (childEnv[key] === undefined) {
      childEnv[key] = value;
    }
  }
}

childEnv.NODE_ORIGIN = profile;

const commandLine = cmdParts
  .map((part) => (/\s/.test(part) ? `"${part.replace(/"/g, '\\"')}"` : part))
  .join(" ");

const child = spawn(commandLine, {
  stdio: "inherit",
  shell: true,
  env: childEnv,
});

child.on("error", (err) => {
  console.error(err);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
