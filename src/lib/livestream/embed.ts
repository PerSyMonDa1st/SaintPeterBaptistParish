export type LivestreamPlatform = "YOUTUBE" | "FACEBOOK";

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const FACEBOOK_HOSTS = new Set([
  "facebook.com",
  "www.facebook.com",
  "web.facebook.com",
  "m.facebook.com",
  "fb.watch",
]);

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
  if (path.startsWith("/watch/")) return segments.length >= 2;
  if (/\/videos?\//i.test(u.pathname)) return segments.length >= 2;
  if (path.startsWith("/reel/")) return segments.length >= 2;
  if (path.includes("/live")) return true;
  return false;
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
    throw new Error("URL must reference a Facebook video, reel, watch, or live broadcast");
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
    return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(validatedFb.toString())}&show_text=false`;
  }

  throw new Error(`Unsupported platform: ${platform}`);
}
