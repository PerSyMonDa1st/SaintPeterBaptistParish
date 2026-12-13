import { describe, expect, it } from "vitest";
import {
  parseAndSanitizeLivestreamUrl,
  resolveAndSanitizeLivestreamUrl,
} from "@/lib/livestream/embed";

describe("US4 Livestream Embed Sanitizer", () => {
  it("converts valid YouTube and Facebook Live URLs to strict allowlisted embeds", () => {
    expect(parseAndSanitizeLivestreamUrl("YOUTUBE", "https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0"
    );
    expect(parseAndSanitizeLivestreamUrl("YOUTUBE", "https://youtu.be/dQw4w9WgXcQ")).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0"
    );
    expect(parseAndSanitizeLivestreamUrl("YOUTUBE", "https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0"
    );
    expect(
      parseAndSanitizeLivestreamUrl("YOUTUBE", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ")
    ).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0");
    expect(
      parseAndSanitizeLivestreamUrl("FACEBOOK", "https://www.facebook.com/spbp/videos/123456789")
    ).toContain("https://www.facebook.com/plugins/video.php?href=");
    expect(
      parseAndSanitizeLivestreamUrl("FACEBOOK", "https://web.facebook.com/spbp/videos/987654321")
    ).toBe(
      `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
        "https://web.facebook.com/spbp/videos/987654321"
      )}&show_text=false`
    );
    expect(
      parseAndSanitizeLivestreamUrl(
        "FACEBOOK",
        `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
          "https://www.facebook.com/spbp/videos/55555"
        )}`
      )
    ).toBe(
      `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
        "https://www.facebook.com/spbp/videos/55555"
      )}&show_text=false`
    );
  });

  it("rejects arbitrary domains, javascript URLs, non-video Facebook URLs, and deep plugin recursion", () => {
    expect(() => parseAndSanitizeLivestreamUrl("YOUTUBE", "javascript:alert(1)")).toThrow();
    expect(() => parseAndSanitizeLivestreamUrl("YOUTUBE", "https://evil.example.com/watch?v=dQw4w9WgXcQ")).toThrow();
    expect(() => parseAndSanitizeLivestreamUrl("FACEBOOK", "http://www.facebook.com/live")).toThrow();
    expect(() => parseAndSanitizeLivestreamUrl("FACEBOOK", "https://www.facebook.com/spbp/about")).toThrow();
    expect(() =>
      parseAndSanitizeLivestreamUrl(
        "FACEBOOK",
        `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent("https://evil.example.com/video")}`
      )
    ).toThrow();

    // 4 nested plugin redirects exceeds depth > 2
    const inner = "https://www.facebook.com/spbp/videos/123";
    const lvl1 = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(inner)}`;
    const lvl2 = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(lvl1)}`;
    const lvl3 = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(lvl2)}`;
    const lvl4 = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(lvl3)}`;
    expect(() => parseAndSanitizeLivestreamUrl("FACEBOOK", lvl4)).toThrow();
  });

  it("accepts Facebook /share/v/, /share/r/, /reels/, and /video.php?v= URLs while rejecting non-video share paths", () => {
    expect(
      parseAndSanitizeLivestreamUrl("FACEBOOK", "https://web.facebook.com/share/v/1CYnW3y1cL/")
    ).toBe(
      `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
        "https://web.facebook.com/share/v/1CYnW3y1cL/"
      )}&show_text=false`
    );
    expect(
      parseAndSanitizeLivestreamUrl("FACEBOOK", "https://www.facebook.com/share/r/abc123/")
    ).toContain("plugins/video.php");
    expect(
      parseAndSanitizeLivestreamUrl("FACEBOOK", "https://www.facebook.com/video.php?v=123456789")
    ).toContain("plugins/video.php");
    expect(
      parseAndSanitizeLivestreamUrl("FACEBOOK", "https://www.facebook.com/reels/123456789")
    ).toContain("plugins/video.php");

    expect(() =>
      parseAndSanitizeLivestreamUrl("FACEBOOK", "https://web.facebook.com/share/p/12345/")
    ).toThrow();
    expect(() =>
      parseAndSanitizeLivestreamUrl("FACEBOOK", "https://web.facebook.com/share/v/")
    ).toThrow();
    expect(() =>
      parseAndSanitizeLivestreamUrl("FACEBOOK", "https://www.facebook.com/video.php")
    ).toThrow();
  });

  it("resolves multi-hop Facebook share redirects to clean canonical video URLs and enforces SSRF/offline safety", async () => {
    const shareUrl = "https://web.facebook.com/share/v/1CYnW3y1cL/";
    let callCount = 0;
    const mockFetch = (async (input: RequestInfo | URL) => {
      callCount += 1;
      const urlStr = String(input);
      if (urlStr === shareUrl) {
        return new Response(null, {
          status: 302,
          headers: { location: "https://web.facebook.com/share/v/1CYnW3y1cL/?_rdc=1&_rdr" },
        });
      }
      return new Response(null, {
        status: 302,
        headers: {
          location:
            "https://web.facebook.com/spbp/videos/1058621677267663/?rdid=abc&share_url=https%3A%2F%2Fweb.facebook.com%2Fshare%2Fv%2F1CYnW3y1cL%2F",
        },
      });
    }) as typeof fetch;

    const resolved = await resolveAndSanitizeLivestreamUrl("FACEBOOK", shareUrl, mockFetch);
    expect(callCount).toBe(2);
    expect(resolved).toBe(
      `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
        "https://www.facebook.com/spbp/videos/1058621677267663/"
      )}&show_text=false`
    );

    // SSRF guard: non-Facebook redirect must fall back safely without leaving allowlist
    const ssrfFetch = (async () =>
      new Response(null, {
        status: 302,
        headers: { location: "https://evil.example.com/steal" },
      })) as typeof fetch;
    const ssrfResult = await resolveAndSanitizeLivestreamUrl("FACEBOOK", shareUrl, ssrfFetch);
    expect(ssrfResult).toBe(
      `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(shareUrl)}&show_text=false`
    );

    // Offline / timeout fallback
    const offlineFetch = (async () => {
      throw new Error("Network down");
    }) as typeof fetch;
    const offlineResult = await resolveAndSanitizeLivestreamUrl("FACEBOOK", shareUrl, offlineFetch);
    expect(offlineResult).toBe(
      `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(shareUrl)}&show_text=false`
    );
  });
});
