export type LivestreamPlatform = "YOUTUBE" | "FACEBOOK";

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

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
    if (host === "youtu.be") {
      videoId = parsed.pathname.split("/").filter(Boolean)[0] ?? null;
    } else if (host === "youtube.com" || host === "www.youtube.com" || host === "m.youtube.com" || host === "www.youtube-nocookie.com") {
      if (parsed.pathname === "/watch") {
        videoId = parsed.searchParams.get("v");
      } else if (parsed.pathname.startsWith("/live/") || parsed.pathname.startsWith("/embed/")) {
        videoId = parsed.pathname.split("/").filter(Boolean)[1] ?? null;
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
    if (
      host !== "facebook.com" &&
      host !== "www.facebook.com" &&
      host !== "fb.watch" &&
      host !== "m.facebook.com"
    ) {
      throw new Error("Unsupported Facebook host");
    }
    if (parsed.pathname === "/plugins/video.php" && parsed.searchParams.get("href")) {
      const innerHref = parsed.searchParams.get("href")!;
      return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(innerHref)}&show_text=false`;
    }
    return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(parsed.toString())}&show_text=false`;
  }

  throw new Error(`Unsupported platform: ${platform}`);
}
