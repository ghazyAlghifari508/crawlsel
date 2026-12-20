import { describe, expect, it } from "vitest";
import { CrawlUrlFilterError, matchesCrawlUrl } from "./url-filter";

describe("isolated crawl URL filter", () => {
  it("accepts every URL when no regex is configured", async () => {
    await expect(matchesCrawlUrl("", "https://sample.example/docs")).resolves.toBe(true);
  });

  it("matches real discovered URLs", async () => {
    await expect(matchesCrawlUrl("/docs/", "https://sample.example/docs/start")).resolves.toBe(
      true,
    );
    await expect(matchesCrawlUrl("/docs/", "https://sample.example/pricing")).resolves.toBe(false);
  });

  it("terminates pathological expressions within the evaluation budget", async () => {
    await expect(matchesCrawlUrl("(a+)+$", `${"a".repeat(2_000)}!`, 200)).rejects.toBeInstanceOf(
      CrawlUrlFilterError,
    );
  });

  it("rejects invalid and overlong expressions with a typed error", async () => {
    await expect(matchesCrawlUrl("[", "https://sample.example/")).rejects.toMatchObject({
      name: "CrawlUrlFilterError",
      message: /valid regular expression/i,
    });
    await expect(matchesCrawlUrl("a".repeat(300), "https://sample.example/")).rejects.toMatchObject(
      {
        name: "CrawlUrlFilterError",
        message: /allowed length/i,
      },
    );
  });
});
