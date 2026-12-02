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
    expect(
      parseAndSanitizeLivestreamUrl("FACEBOOK", "https://www.facebook.com/spbp/videos/123456789")
    ).toContain("https://www.facebook.com/plugins/video.php?href=");
  });

  it("rejects arbitrary domains, javascript URLs, and non-HTTPS embeds", () => {
    expect(() => parseAndSanitizeLivestreamUrl("YOUTUBE", "javascript:alert(1)")).toThrow();
    expect(() => parseAndSanitizeLivestreamUrl("YOUTUBE", "https://evil.example.com/watch?v=dQw4w9WgXcQ")).toThrow();
    expect(() => parseAndSanitizeLivestreamUrl("FACEBOOK", "http://www.facebook.com/live")).toThrow();
  });
});
