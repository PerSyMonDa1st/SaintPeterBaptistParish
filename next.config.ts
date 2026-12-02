import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const isVercel = Boolean(process.env.VERCEL);
const maxAttachmentMb =
  process.env.NEXT_PUBLIC_MAX_ATTACHMENT_MB ||
  process.env.MAX_ATTACHMENT_MB ||
  (isVercel ? "4" : "10");

const nextConfig: NextConfig = {
  ...(isVercel ? {} : { output: "standalone" }),
  outputFileTracingRoot: projectRoot,
  serverExternalPackages: ["@node-rs/argon2", "pg", "nodemailer"],
  env: {
    NEXT_PUBLIC_MAX_ATTACHMENT_MB: maxAttachmentMb,
  },
};

export default nextConfig;
