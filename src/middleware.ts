import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "frame-src 'self' https://www.youtube-nocookie.com https://www.facebook.com https://maps.google.com https://www.google.com",
  "connect-src 'self'",
  "frame-ancestors 'self'",
].join("; ");

function applySecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set("Content-Security-Policy", CSP_HEADER);
  response.headers.set("X-Frame-Options", "SAMEORIGIN");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return response;
}

export function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const method = req.method.toUpperCase();
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";

  const isRateLimitedRoute =
    path === "/api/admin/auth/login" ||
    path.startsWith("/api/public/track/") ||
    path.startsWith("/api/public/verify/") ||
    (path.startsWith("/api/public/") && method !== "GET");

  if (isRateLimitedRoute) {
    const limit = path === "/api/admin/auth/login" ? 15 : 60;
    const res = checkRateLimit(`${ip}:${path.split("/").slice(0, 4).join("/")}`, limit, 60_000);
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
    return applySecurityHeaders(NextResponse.redirect(loginUrl, 307));
  }

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-pathname", path);
  if (req.nextUrl.search) {
    requestHeaders.set("x-search", req.nextUrl.search);
  }
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  return applySecurityHeaders(response);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
