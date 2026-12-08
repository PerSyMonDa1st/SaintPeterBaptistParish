import { z } from "zod";

export const DEV_DEFAULT_FILE_ENCRYPTION_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
export const DEV_DEFAULT_QR_SIGNING_SECRET = "dev-qr-signing-secret-change-in-production";
export const DEV_DEFAULT_SYNC_SHARED_SECRET = "dev-sync-shared-secret-change-in-production";

const emptyToUndefined = (val: unknown) => (val === "" ? undefined : val);

const optionalBooleanEnv = z.preprocess((val) => {
  if (val === undefined || val === "") return undefined;
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const normalized = val.trim().toLowerCase();
    if (["true", "1", "yes", "on"].includes(normalized)) return true;
    if (["false", "0", "no", "off"].includes(normalized)) return false;
  }
  return val;
}, z.boolean().optional());

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NODE_ORIGIN: z.enum(["local", "cloud"]).default("cloud"),
  NODE_ID: z.string().min(1).default("spbp-cloud-primary"),
  APP_BASE_URL: z.string().url().default("http://localhost:3000"),
  PARISH_NAME: z.string().min(1).default("San Pedro Bautista Parish"),

  DATABASE_URL: z.string().min(1).default("postgres://spbp:spbp_dev_password@localhost:5433/spbp_cloud"),
  DATABASE_URL_UNPOOLED: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  PG_POOL_MAX: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(50).optional()),

  AWS_ENDPOINT_URL_S3: z.preprocess(emptyToUndefined, z.string().url().optional()),
  AWS_REGION: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  AWS_ACCESS_KEY_ID: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  AWS_SECRET_ACCESS_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),

  S3_ENDPOINT: z.preprocess(emptyToUndefined, z.string().url().optional()),
  S3_REGION: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  S3_BUCKET: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  S3_ACCESS_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  S3_SECRET_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  S3_FORCE_PATH_STYLE: optionalBooleanEnv.transform((v) => v ?? true),
  S3_AUTO_CREATE_BUCKET: optionalBooleanEnv,
  MAX_ATTACHMENT_MB: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(50).optional()),

  FILE_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, "FILE_ENCRYPTION_KEY must be a 64-char hex 256-bit key")
    .default(DEV_DEFAULT_FILE_ENCRYPTION_KEY),
  QR_SIGNING_SECRET: z.string().min(16).default(DEV_DEFAULT_QR_SIGNING_SECRET),
  SYNC_SHARED_SECRET: z.string().min(16).default(DEV_DEFAULT_SYNC_SHARED_SECRET),
  CLOUD_SYNC_BASE_URL: z.string().url().optional(),
  CRON_SECRET: z.preprocess(emptyToUndefined, z.string().min(16).optional()),

  PAYMENT_PROVIDER: z.enum(["paymongo", "xendit"]).default("paymongo"),
  PAYMONGO_SECRET_KEY: z.string().optional(),
  PAYMONGO_WEBHOOK_SECRET: z.string().optional(),
  XENDIT_SECRET_KEY: z.string().optional(),
  XENDIT_WEBHOOK_TOKEN: z.string().optional(),

  BANK_EMAIL_WEBHOOK_SECRET: z.preprocess(emptyToUndefined, z.string().min(16).optional()),
  MARIBANK_ALERT_SENDER: z
    .preprocess(emptyToUndefined, z.string().email().optional())
    .transform((v) => (v ?? "alerts@maribank.com.ph").toLowerCase()),
  MARIBANK_DKIM_DOMAINS: z
    .preprocess(emptyToUndefined, z.string().optional())
    .transform((v) =>
      (v ?? "maribank.com.ph")
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    ),
  MARIBANK_EMAIL_REQUIRE_DKIM: optionalBooleanEnv.transform((v) => v ?? true),
  MARIBANK_ACCOUNT_LAST4: z
    .preprocess(emptyToUndefined, z.string().regex(/^\d{4}$/).optional())
    .default("2400"),
  MARIBANK_QRPH_BASE_PAYLOAD: z.preprocess(
    emptyToUndefined,
    z.string().min(40).max(512).optional()
  ),
  PAYMENT_SESSION_TTL_MINUTES: z
    .preprocess(emptyToUndefined, z.coerce.number().int().min(5).max(180).optional())
    .default(30),
  MASS_INTENTION_CUTOFF_MINUTES: z
    .preprocess(emptyToUndefined, z.coerce.number().int().min(0).max(1440).optional())
    .default(120),

  EMAIL_PROVIDER: z.enum(["smtp", "resend"]).default("smtp"),
  EMAIL_FROM: z.string().default("SPBP Parish Office <no-reply@spbp.local>"),
  SMTP_HOST: z.string().default("localhost"),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
}).transform((raw) => ({
  ...raw,
  S3_ENDPOINT: raw.S3_ENDPOINT ?? raw.AWS_ENDPOINT_URL_S3 ?? "http://localhost:9000",
  S3_REGION: raw.S3_REGION ?? raw.AWS_REGION ?? "ap-southeast-1",
  S3_BUCKET: raw.S3_BUCKET ?? (raw.AWS_ENDPOINT_URL_S3 ? "uploads" : "spbp-documents"),
  S3_ACCESS_KEY: raw.S3_ACCESS_KEY ?? raw.AWS_ACCESS_KEY_ID ?? "spbp_minio",
  S3_SECRET_KEY: raw.S3_SECRET_KEY ?? raw.AWS_SECRET_ACCESS_KEY ?? "spbp_minio_password",
}));

export type AppEnv = z.infer<typeof envSchema>;

export function assertProductionEnvSafe(env: AppEnv): void {
  if (
    env.NODE_ENV !== "production" ||
    process.env.NEXT_PHASE === "phase-production-build" ||
    process.env.ALLOW_INSECURE_DEV_DEFAULTS === "true"
  ) {
    return;
  }

  const failures: string[] = [];

  if (env.FILE_ENCRYPTION_KEY.toLowerCase() === DEV_DEFAULT_FILE_ENCRYPTION_KEY) {
    failures.push("FILE_ENCRYPTION_KEY must not use the default development key");
  }
  if (
    env.QR_SIGNING_SECRET === DEV_DEFAULT_QR_SIGNING_SECRET ||
    env.QR_SIGNING_SECRET.startsWith("replace-with-")
  ) {
    failures.push("QR_SIGNING_SECRET must be set to a unique production secret");
  }
  if (
    env.SYNC_SHARED_SECRET === DEV_DEFAULT_SYNC_SHARED_SECRET ||
    env.SYNC_SHARED_SECRET.startsWith("replace-with-")
  ) {
    failures.push("SYNC_SHARED_SECRET must be set to a unique production secret");
  }
  if (
    env.DATABASE_URL.includes("spbp_dev_password") ||
    env.DATABASE_URL.includes("change_me_pg_password")
  ) {
    failures.push("DATABASE_URL must not use default development credentials");
  }
  if (
    env.S3_SECRET_KEY === "spbp_minio_password" ||
    env.S3_SECRET_KEY === "change_me_minio_secret"
  ) {
    failures.push("S3_SECRET_KEY must not use default MinIO development credentials");
  }
  if (env.NODE_ORIGIN === "cloud" && !env.APP_BASE_URL.startsWith("https://")) {
    failures.push("APP_BASE_URL must use https:// when NODE_ORIGIN=cloud in production");
  }
  if (env.NODE_ORIGIN === "local" && !env.APP_BASE_URL.startsWith("https://")) {
    const hostname = new URL(env.APP_BASE_URL).hostname.toLowerCase();
    if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(hostname)) {
      failures.push(
        "APP_BASE_URL must use https:// for non-loopback local-office deployments in production"
      );
    }
  }
  if (env.CLOUD_SYNC_BASE_URL && !env.CLOUD_SYNC_BASE_URL.startsWith("https://")) {
    failures.push("CLOUD_SYNC_BASE_URL must use https:// in production");
  }
  if (env.CRON_SECRET && env.CRON_SECRET.startsWith("replace-with-")) {
    failures.push("CRON_SECRET must be set to a unique production secret");
  }
  if (
    env.BANK_EMAIL_WEBHOOK_SECRET &&
    env.BANK_EMAIL_WEBHOOK_SECRET.startsWith("replace-with-")
  ) {
    failures.push("BANK_EMAIL_WEBHOOK_SECRET must be set to a unique production secret");
  }
  if (env.PAYMONGO_WEBHOOK_SECRET && /replace/i.test(env.PAYMONGO_WEBHOOK_SECRET)) {
    failures.push("PAYMONGO_WEBHOOK_SECRET must not use a placeholder value in production");
  }
  if (env.XENDIT_WEBHOOK_TOKEN && /replace/i.test(env.XENDIT_WEBHOOK_TOKEN)) {
    failures.push("XENDIT_WEBHOOK_TOKEN must not use a placeholder value in production");
  }

  if (failures.length > 0) {
    throw new Error(`Unsafe production configuration: ${failures.join("; ")}`);
  }
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    const normalizedEnv = Object.fromEntries(
      Object.entries(process.env).map(([key, value]) => [
        key,
        typeof value === "string" ? value.trim() : value,
      ])
    );
    const parsed = envSchema.parse(normalizedEnv);
    assertProductionEnvSafe(parsed);
    cachedEnv = parsed;
  }
  return cachedEnv;
}

export function resetEnvCacheForTest(): void {
  cachedEnv = null;
}
