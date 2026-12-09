interface Bucket {
  count: number;
  resetAt: number;
}

export const MAX_RATE_LIMIT_BUCKETS = 10_000;

const buckets = new Map<string, Bucket>();

/** Extracts client IP from trusted rightmost/edge headers to avoid X-Forwarded-For leftmost spoofing. */
export function extractClientIp(headers: Headers): string {
  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp.slice(0, 64);

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);

  const vercelFwd = headers.get("x-vercel-forwarded-for");
  if (vercelFwd) {
    const parts = vercelFwd
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1].slice(0, 64);
  }

  const xff = headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1].slice(0, 64);
  }

  return "local";
}

/** Edge-safe in-memory IP rate limiter with bounded map growth. */
export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  nowMs = Date.now()
): { allowed: boolean; retryAfterSec: number } {
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= nowMs) {
    if (!existing && buckets.size >= MAX_RATE_LIMIT_BUCKETS) {
      for (const [k, b] of buckets.entries()) {
        if (b.resetAt <= nowMs) buckets.delete(k);
      }
      while (buckets.size >= MAX_RATE_LIMIT_BUCKETS) {
        const oldest = buckets.keys().next().value;
        if (oldest === undefined) break;
        buckets.delete(oldest);
      }
    }
    buckets.set(key, { count: 1, resetAt: nowMs + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000)),
    };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

export function getRateLimitBucketCountForTest(): number {
  return buckets.size;
}
