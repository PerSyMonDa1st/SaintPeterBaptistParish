import { NextRequest, NextResponse } from "next/server";
import {
  LOCALE_COOKIE_NAME,
  localizePath,
  stripLocalePrefix,
} from "@/i18n/config";
import { checkRateLimit, extractClientIp } from "@/lib/rate-limit";

const SCRIPT_SRC =
  process.env.NODE_ENV === "production"
    ? "script-src 'self' 'unsafe-inline'"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";

const CSP_HEADER = [
  "default-src 'self'",
  SCRIPT_SRC,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "frame-src 'self' https://www.youtube-nocookie.com https://www.facebook.com https://web.facebook.com https://m.facebook.com https://maps.google.com https://www.google.com",
  "connect-src 'self'",
  "frame-ancestors 'self'",
].join("; ");

const PUBLIC_ASSET_OR_META =
  /^\/(images\/|robots\.txt$|sitemap\.xml$|icon\.png$|apple-icon\.png$)|\.[^/]+$/;

function applySecurityHeaders(response: NextResponse, req: NextRequest): NextResponse {
  if (!req.nextUrl.pathname.startsWith("/api/admin/documents/")) {
    response.headers.set("Content-Security-Policy", CSP_HEADER);
  }
  response.headers.set("X-Frame-Options", "SAMEORIGIN");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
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
    path === "/api/office/auth/login" ||
    path.startsWith("/api/public/track/") ||
    path.startsWith("/api/public/verify/") ||
    (path.startsWith("/api/public/") && method !== "GET");

  if (isRateLimitedRoute) {
    const limit =
      path === "/api/admin/auth/login" || path === "/api/office/auth/login"
        ? 15
        : isSessionCreateRoute
          ? 10
          : 60;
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

  const isAdminRoute = path === "/admin" || path.startsWith("/admin/");
  if (isAdminRoute) {
    const isProtectedAdminPage = path !== "/admin/login";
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
    return applySecurityHeaders(NextResponse.next({ request: { headers: requestHeaders } }), req);
  }

  const isOfficeRoute = path === "/office" || path.startsWith("/office/");
  if (isOfficeRoute) {
    const hasParishDb = Boolean(process.env.PARISHDB_URL?.trim());
    const isProtectedOfficePage = hasParishDb && path !== "/office/login";
    if (isProtectedOfficePage && !req.cookies.get("spbp_office_session")?.value) {
      const loginUrl = new URL("/office/login", req.url);
      return applySecurityHeaders(NextResponse.redirect(loginUrl, 307), req);
    }

    const requestHeaders = new Headers(req.headers);
    requestHeaders.set("x-pathname", path);
    if (req.nextUrl.search) {
      requestHeaders.set("x-search", req.nextUrl.search);
    }
    return applySecurityHeaders(NextResponse.next({ request: { headers: requestHeaders } }), req);
  }

  if (path.startsWith("/api/") || PUBLIC_ASSET_OR_META.test(path)) {
    return applySecurityHeaders(NextResponse.next(), req);
  }

  if (path === "/en" || path.startsWith("/en/")) {
    const { pathname: cleanPath } = stripLocalePrefix(path);
    const targetUrl = new URL(`${cleanPath}${req.nextUrl.search}`, req.url);
    return applySecurityHeaders(NextResponse.redirect(targetUrl, 308), req);
  }

  if (
    path === "/tl" ||
    path.startsWith("/tl/") ||
    path === "/bcl" ||
    path.startsWith("/bcl/")
  ) {
    return applySecurityHeaders(NextResponse.next(), req);
  }

  const cookieLocale = req.cookies.get(LOCALE_COOKIE_NAME)?.value;
  if (cookieLocale === "tl" || cookieLocale === "bcl") {
    const localizedTarget = new URL(
      `${localizePath(path, cookieLocale)}${req.nextUrl.search}`,
      req.url
    );
    return applySecurityHeaders(NextResponse.redirect(localizedTarget, 307), req);
  }

  const rewriteUrl = req.nextUrl.clone();
  rewriteUrl.pathname = path === "/" ? "/en" : `/en${path}`;
  return applySecurityHeaders(NextResponse.rewrite(rewriteUrl), req);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|robots.txt|sitemap.xml|images/).*)",
  ],
};
