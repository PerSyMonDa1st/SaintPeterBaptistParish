import { timingSafeEqual } from "node:crypto";
import { NextRequest } from "next/server";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { processNotificationOutboxOnce } from "@/worker/notification-worker";

export const dynamic = "force-dynamic";

function verifyCronAuth(req: NextRequest): void {
  const expected = getEnv().CRON_SECRET;
  if (!expected) {
    throw new HttpError(503, "Cron endpoint is not configured (CRON_SECRET missing).");
  }

  const authHeader = req.headers.get("authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) {
    throw new HttpError(401, "Unauthorized");
  }

  const token = authHeader.slice("Bearer ".length).trim();
  const tokenBuf = Buffer.from(token, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (tokenBuf.length !== expectedBuf.length || !timingSafeEqual(tokenBuf, expectedBuf)) {
    throw new HttpError(401, "Unauthorized");
  }
}

async function handleCron(req: NextRequest) {
  try {
    verifyCronAuth(req);
    const result = await processNotificationOutboxOnce();
    return jsonOk({ ok: true, ...result });
  } catch (err) {
    return jsonError(err);
  }
}

export async function GET(req: NextRequest) {
  return handleCron(req);
}

export async function POST(req: NextRequest) {
  return handleCron(req);
}
