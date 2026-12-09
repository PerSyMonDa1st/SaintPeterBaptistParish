import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, extractClientIp } from "@/lib/rate-limit";

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "frame-src 'self' https://www.youtube-nocookie.com https://www.facebook.com https://maps.google.com https://www.google.com",
  "connect-src 'self'",
  "frame-ancestors 'self'",
].join("; ");

function applySecurityHeaders(response: NextResponse, req: NextRequest): NextResponse {
  if (!req.nextUrl.pathname.startsWith("/api/admin/documents/")) {
    response.headers.set("Content-Security-Policy", CSP_HEADER);
  }
  response.headers.set("X-Frame-Options", "SAMEORIGIN");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  const isHttps =
    req.nextUrl.protocol === "https:" ||
    req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https";
  if (isHttps) {
    response.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  return response;
}

export function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const method = req.method.toUpperCase();
  const ip = extractClientIp(req.headers);

  const isSessionCreateRoute =
    method === "POST" &&
    (path === "/api/public/donations/maribank-session" ||
      path === "/api/public/mass-intentions");

  const isRateLimitedRoute =
    path === "/api/admin/auth/login" ||
    path.startsWith("/api/public/track/") ||
    path.startsWith("/api/public/verify/") ||
    (path.startsWith("/api/public/") && method !== "GET");

  if (isRateLimitedRoute) {
    const limit = path === "/api/admin/auth/login" ? 15 : isSessionCreateRoute ? 10 : 60;
    const rateKey = isSessionCreateRoute
      ? `${ip}:/api/public/session-create`
      : `${ip}:${path.split("/").slice(0, 4).join("/")}`;
    const res = checkRateLimit(rateKey, limit, 60_000);
    if (!res.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please wait a moment and try again." },
        {
          status: 429,
          headers: { "Retry-After": String(res.retryAfterSec) },
        }
      );
    }
  }

  const isProtectedAdminPage = (path === "/admin" || path.startsWith("/admin/")) && path !== "/admin/login";
  if (isProtectedAdminPage && !req.cookies.get("spbp_staff_session")?.value) {
    const loginUrl = new URL("/admin/login", req.url);
    if (path !== "/admin" || req.nextUrl.search) {
      loginUrl.searchParams.set("next", `${path}${req.nextUrl.search}`);
    }
    return applySecurityHeaders(NextResponse.redirect(loginUrl, 307), req);
  }

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-pathname", path);
  if (req.nextUrl.search) {
    requestHeaders.set("x-search", req.nextUrl.search);
  }
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  return applySecurityHeaders(response, req);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
