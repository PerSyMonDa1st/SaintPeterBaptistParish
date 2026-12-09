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
  poweredByHeader: false,
  outputFileTracingRoot: projectRoot,
  serverExternalPackages: ["@node-rs/argon2", "pg", "nodemailer"],
  images: {
    formats: ["image/avif", "image/webp"],
  },
  async redirects() {
    return [
      {
        source: "/blogs",
        destination: "/bulletins",
        permanent: true,
      },
      {
        source: "/blogs/:slug",
        destination: "/bulletins/:slug",
        permanent: true,
      },
      {
        source: "/:locale(tl|bcl)/blogs",
        destination: "/:locale/bulletins",
        permanent: true,
      },
      {
        source: "/:locale(tl|bcl)/blogs/:slug",
        destination: "/:locale/bulletins/:slug",
        permanent: true,
      },
    ];
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "motion"],
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },
  env: {
    NEXT_PUBLIC_MAX_ATTACHMENT_MB: maxAttachmentMb,
  },
};

export default nextConfig;
