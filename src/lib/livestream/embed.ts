export type LivestreamPlatform = "YOUTUBE" | "FACEBOOK";

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const FACEBOOK_HOSTS = new Set([
  "facebook.com",
  "www.facebook.com",
  "web.facebook.com",
  "m.facebook.com",
  "fb.watch",
]);

const FACEBOOK_TRACKING_PARAMS = [
  "rdid",
  "share_url",
  "_rdc",
  "_rdr",
  "mibextid",
  "fs",
  "s",
];

function isValidFacebookVideoPath(u: URL): boolean {
  const host = u.hostname.toLowerCase();
  const segments = u.pathname.split("/").filter(Boolean);
  if (host === "fb.watch") {
    return segments.length >= 1;
  }
  const path = u.pathname.toLowerCase();
  if (path === "/watch" || path === "/watch/") {
    return Boolean(u.searchParams.get("v")?.trim());
  }
  if (path === "/video.php") {
    return Boolean(u.searchParams.get("v")?.trim());
  }
  if (path.startsWith("/watch/")) return segments.length >= 2;
  if (/\/videos?\//i.test(u.pathname)) return segments.length >= 2;
  if (path.startsWith("/reel/") || path.startsWith("/reels/")) return segments.length >= 2;
  if (
    segments.length >= 3 &&
    segments[0].toLowerCase() === "share" &&
    (segments[1].toLowerCase() === "v" || segments[1].toLowerCase() === "r")
  ) {
    return true;
  }
  if (path.includes("/live")) return true;
  return false;
}

function isFacebookShortOrShareUrl(u: URL): boolean {
  const host = u.hostname.toLowerCase();
  if (host === "fb.watch") return true;
  const segments = u.pathname.split("/").filter(Boolean);
  return segments[0]?.toLowerCase() === "share";
}

function cleanResolvedFacebookUrl(u: URL): URL {
  const cleaned = new URL(u.toString());
  const host = cleaned.hostname.toLowerCase();
  if (host === "web.facebook.com" || host === "m.facebook.com" || host === "facebook.com") {
    cleaned.hostname = "www.facebook.com";
  }
  for (const param of FACEBOOK_TRACKING_PARAMS) {
    cleaned.searchParams.delete(param);
  }
  return cleaned;
}

function buildFacebookPluginUrl(target: URL): string {
  return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(target.toString())}&show_text=false`;
}

function validateFacebookVideoUrl(rawUrl: string, depth = 0): URL {
  if (depth > 2) {
    throw new Error("Nested Facebook plugin URLs are not permitted");
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid Facebook livestream URL");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Livestream URL must use HTTPS");
  }
  const host = parsed.hostname.toLowerCase();
  if (!FACEBOOK_HOSTS.has(host)) {
    throw new Error("Unsupported Facebook host");
  }
  if (parsed.pathname === "/plugins/video.php") {
    const innerHref = parsed.searchParams.get("href")?.trim();
    if (!innerHref) {
      throw new Error("Facebook plugin URL is missing an inner href target");
    }
    return validateFacebookVideoUrl(innerHref, depth + 1);
  }
  if (!isValidFacebookVideoPath(parsed)) {
    throw new Error("URL must reference a Facebook video, share link, reel, watch, or live broadcast");
  }
  return parsed;
}

/** Validates and converts YouTube or Facebook Live URLs to safe allowlisted embed URLs. */
export function parseAndSanitizeLivestreamUrl(
  platform: LivestreamPlatform,
  rawUrl: string
): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid livestream URL");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Livestream URL must use HTTPS");
  }

  const host = parsed.hostname.toLowerCase();

  if (platform === "YOUTUBE") {
    let videoId: string | null = null;
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (host === "youtu.be") {
      videoId = segments[0] ?? null;
    } else if (
      host === "youtube.com" ||
      host === "www.youtube.com" ||
      host === "m.youtube.com" ||
      host === "youtube-nocookie.com" ||
      host === "www.youtube-nocookie.com"
    ) {
      if (parsed.pathname === "/watch" || parsed.pathname === "/watch/") {
        videoId = parsed.searchParams.get("v");
      } else if (
        segments[0] === "live" ||
        segments[0] === "embed" ||
        segments[0] === "shorts"
      ) {
        videoId = segments[1] ?? null;
      }
    } else {
      throw new Error("Unsupported YouTube host");
    }

    if (!videoId || !YOUTUBE_ID_RE.test(videoId)) {
      throw new Error("Could not extract a valid 11-character YouTube video ID");
    }
    return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`;
  }

  if (platform === "FACEBOOK") {
    const validatedFb = validateFacebookVideoUrl(parsed.toString());
    return buildFacebookPluginUrl(validatedFb);
  }

  throw new Error(`Unsupported platform: ${platform}`);
}

/**
 * Validates and converts YouTube or Facebook Live URLs to safe allowlisted embed URLs,
 * resolving Facebook `/share/v/...`, `/share/r/...`, and `fb.watch` redirects to their
 * canonical video URL so Facebook's `plugins/video.php` iframe loads reliably.
 */
export async function resolveAndSanitizeLivestreamUrl(
  platform: LivestreamPlatform,
  rawUrl: string,
  fetchImpl: typeof fetch = fetch
): Promise<string> {
  const fallbackEmbedUrl = parseAndSanitizeLivestreamUrl(platform, rawUrl);
  if (platform !== "FACEBOOK") {
    return fallbackEmbedUrl;
  }

  const validatedFb = validateFacebookVideoUrl(rawUrl);
  if (!isFacebookShortOrShareUrl(validatedFb)) {
    return fallbackEmbedUrl;
  }

  try {
    let currentUrl = validatedFb;
    for (let hop = 0; hop < 5; hop++) {
      const res = await fetchImpl(currentUrl.toString(), {
        method: "GET",
        redirect: "manual",
        headers: { "user-agent": "facebookexternalhit/1.1" },
        signal: AbortSignal.timeout(4000),
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) break;

        let nextUrl: URL;
        try {
          nextUrl = new URL(location, currentUrl);
        } catch {
          break;
        }
        if (nextUrl.protocol !== "https:" || !FACEBOOK_HOSTS.has(nextUrl.hostname.toLowerCase())) {
          break;
        }
        if (isValidFacebookVideoPath(nextUrl) && !isFacebookShortOrShareUrl(nextUrl)) {
          return buildFacebookPluginUrl(cleanResolvedFacebookUrl(nextUrl));
        }
        currentUrl = nextUrl;
        continue;
      }

      if (res.ok) {
        const html = await res.text();
        const candidate =
          html.match(/<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i)?.[1] ??
          html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i)?.[1];
        if (candidate) {
          try {
            const nextUrl = new URL(candidate, currentUrl);
            if (
              nextUrl.protocol === "https:" &&
              FACEBOOK_HOSTS.has(nextUrl.hostname.toLowerCase()) &&
              isValidFacebookVideoPath(nextUrl) &&
              !isFacebookShortOrShareUrl(nextUrl)
            ) {
              return buildFacebookPluginUrl(cleanResolvedFacebookUrl(nextUrl));
            }
          } catch {
            // Ignore malformed canonical tag and fall back
          }
        }
      }
      break;
    }
  } catch {
    // Gracefully fall back when offline or on transient network timeout
  }

  return fallbackEmbedUrl;
}
