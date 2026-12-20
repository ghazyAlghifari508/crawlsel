import { describe, expect, it } from "vitest";
import { safeScrapeFilename } from "~/features/scrape/utils/filename";

describe("safeScrapeFilename", () => {
  it("derives a domain and bounded path filename", () => {
    expect(
      safeScrapeFilename("stitch.withgoogle.com", "html", "https://stitch.withgoogle.com/home"),
    ).toBe("stitch.withgoogle.com-home.html");
    expect(
      safeScrapeFilename("example.com", "jpg", "https://example.com/a/b/c/d?q=1", "screenshot"),
    ).toBe("example.com-a-b-c-screenshot.jpg");
  });

  it("sanitizes unsafe characters and falls back safely", () => {
    expect(safeScrapeFilename("evil/.. domain", "html")).toBe("evil-..-domain.html");
    expect(safeScrapeFilename("", "html")).toBe("site.html");
    expect(safeScrapeFilename("example.com", "h t/m", "not a url")).toBe("example.com.htm");
    expect(safeScrapeFilename("example.com", "html", "https://example.com/")).toBe(
      "example.com.html",
    );
    expect(safeScrapeFilename(`${"a".repeat(200)}.com`, "html")).toHaveLength(125);
  });
});
