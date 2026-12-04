import { describe, expect, it } from "vitest";
import { parseAndSanitizeLivestreamUrl } from "@/lib/livestream/embed";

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
});
