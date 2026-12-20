import { describe, expect, it } from "vitest";
import type { CrawlPageContent } from "~/db/schema";
import { crawlSettingsSchema } from "~/features/scrape/types/request";
import { ExtractionError } from "~/lib/errors";
import { type CrawledPage, crawlWebsite } from "./engine";
import { isCrawlScope } from "./scope";

interface CrawlInput {
  maxPages?: number;
  maxDepth?: number;
  urlRegex?: string;
  mainContentOnly?: boolean;
  followSubdomains?: boolean;
  includeLinks?: boolean;
  includeImages?: boolean;
}

function settings(overrides: CrawlInput = {}) {
  return crawlSettingsSchema.parse(overrides);
}

function content(overrides: Partial<CrawlPageContent> = {}): CrawlPageContent {
  return {
    description: null,
    headings: [],
    text: "",
    links: [],
    images: [],
    patterns: [],
    ...overrides,
  };
}

function completedPage(url: string, overrides: Partial<CrawledPage> = {}): CrawledPage {
  return {
    url,
    parentUrl: null,
    depth: 0,
    status: "completed",
    title: "Stored",
    httpStatus: 200,
    content: content({ outgoingPages: [] }),
    error: null,
    failureCode: null,
    ...overrides,
  };
}

describe("crawl scope", () => {
  it("restricts scope to the seed host and explicitly permitted descendants", () => {
    expect(isCrawlScope("https://child.sample.example/a", "https://sample.example", false)).toBe(
      false,
    );
    expect(isCrawlScope("https://child.sample.example/a", "https://sample.example", true)).toBe(
      true,
    );
    expect(isCrawlScope("https://sample.example.evil.test/a", "https://sample.example", true)).toBe(
      false,
    );
    expect(isCrawlScope("https://user:pass@sample.example/", "https://sample.example", false)).toBe(
      false,
    );
    expect(isCrawlScope("ftp://sample.example/a", "https://sample.example", false)).toBe(false);
    expect(isCrawlScope("https://sample.example:8443/a", "https://sample.example", false)).toBe(
      false,
    );
  });
});

describe("bounded crawl traversal", () => {
  it("aborts before loading a canceled job", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      crawlWebsite("https://sample.example/", settings(), {
        signal: controller.signal,
        load: async () => {
          throw new Error("Must not load");
        },
        robots: async () => "",
      }),
    ).rejects.toMatchObject({ code: "JOB_TIMEOUT" });
  });

  it("does not traverse stylesheet or alternate metadata URLs", async () => {
    const calls: string[] = [];
    const pages = await crawlWebsite("https://sample.example/", settings(), {
      load: async (url) => {
        calls.push(url);
        return {
          html: '<html><head><link href="/style.css" rel="stylesheet"></head><body>Content</body></html>',
          status: 200,
          finalUrl: url,
        };
      },
      robots: async () => "",
    });
    expect(calls).toEqual(["https://sample.example/"]);
    expect(pages[0]?.status).toBe("completed");
  });

  it("resumes a persisted frontier without refetching completed pages", async () => {
    const calls: string[] = [];
    const pages = await crawlWebsite("https://sample.example/", settings({ includeLinks: false }), {
      completed: [completedPage("https://sample.example/")],
      frontier: [
        { url: "https://sample.example/next", parentUrl: "https://sample.example/", depth: 1 },
      ],
      load: async (url) => {
        calls.push(url);
        return { html: "<html><body>Next page</body></html>", status: 200, finalUrl: url };
      },
      robots: async () => "",
    });
    expect(calls).toEqual(["https://sample.example/next"]);
    expect(pages.map((page) => page.status)).toEqual(["completed", "completed"]);
  });

  it("rediscovers links from a reused completed page through the frontier", async () => {
    const discovered: Array<[string, string, number]> = [];
    const calls: string[] = [];
    const pages = await crawlWebsite("https://sample.example/", settings(), {
      completed: [
        completedPage("https://sample.example/", {
          content: content({ outgoingPages: ["https://sample.example/next"] }),
        }),
      ],
      onDiscovered: async (url, parentUrl, depth) => {
        discovered.push([url, parentUrl, depth]);
      },
      load: async (url) => {
        calls.push(url);
        return { html: "<html><body>Next</body></html>", status: 200, finalUrl: url };
      },
      robots: async () => "",
    });
    expect(calls).toEqual(["https://sample.example/next"]);
    expect(discovered).toEqual([["https://sample.example/next", "https://sample.example/", 1]]);
    expect(pages.map((page) => page.url)).toEqual([
      "https://sample.example/",
      "https://sample.example/next",
    ]);
  });

  it("honors breadth-first order and depth limits", async () => {
    const calls: string[] = [];
    const html = (links: string[], body = "Page") =>
      `<html><body><main><p>${body}</p>${links
        .map((href) => `<a href="${href}">link</a>`)
        .join("")}</main></body></html>`;
    const pages = await crawlWebsite("https://sample.example/", settings({ maxDepth: 2 }), {
      load: async (url) => {
        calls.push(url);
        if (url.endsWith("/")) return { html: html(["/a", "/b"]), status: 200, finalUrl: url };
        if (url.endsWith("/a")) return { html: html(["/c"]), status: 200, finalUrl: url };
        return { html: html([]), status: 200, finalUrl: url };
      },
      robots: async () => "",
    });
    expect(calls).toEqual([
      "https://sample.example/",
      "https://sample.example/a",
      "https://sample.example/b",
      "https://sample.example/c",
    ]);
    expect(pages.map((page) => page.depth)).toEqual([0, 1, 1, 2]);

    const limitedCalls: string[] = [];
    const limited = await crawlWebsite("https://sample.example/", settings({ maxDepth: 1 }), {
      load: async (url) => {
        limitedCalls.push(url);
        if (url.endsWith("/")) return { html: html(["/a"]), status: 200, finalUrl: url };
        if (url.endsWith("/a")) return { html: html(["/deep"]), status: 200, finalUrl: url };
        return { html: html([]), status: 200, finalUrl: url };
      },
      robots: async () => "",
    });
    expect(limitedCalls).toEqual(["https://sample.example/", "https://sample.example/a"]);
    expect(limited.map((page) => page.depth)).toEqual([0, 1]);
  });

  it("depth zero captures only the seed and include flags change output", async () => {
    const calls: string[] = [];
    const pages = await crawlWebsite(
      "https://sample.example/",
      settings({ maxDepth: 0, includeLinks: false, includeImages: false }),
      {
        load: async (url) => {
          calls.push(url);
          return {
            html: '<html><title>Sample</title><body><nav>Navigation</nav><main><h1>Article</h1><a href="/next">Next</a><img src="/photo.png"></main></body></html>',
            status: 200,
            finalUrl: url,
          };
        },
        robots: async () => "",
      },
    );
    expect(calls).toEqual(["https://sample.example/"]);
    expect(pages[0]?.content?.links).toEqual([]);
    expect(pages[0]?.content?.images).toEqual([]);
    expect(pages[0]?.content?.internalLinks).toEqual([]);
    expect(pages[0]?.content?.externalLinks).toEqual([]);
    expect(pages[0]?.content?.outgoingPages).toEqual(["https://sample.example/next"]);
    expect(pages[0]?.content?.text).not.toContain("Navigation");
  });

  it("deduplicates links, enforces max pages and retains failed pages", async () => {
    const calls: string[] = [];
    const pages = await crawlWebsite("https://sample.example/", settings({ maxPages: 2 }), {
      load: async (url) => {
        calls.push(url);
        if (url.endsWith("/next")) throw new Error("Fetch failed");
        return {
          html: '<html><body><a href="/next">One</a><a href="/next#part">Duplicate</a><a href="/third">Three</a></body></html>',
          status: 200,
          finalUrl: url,
        };
      },
      robots: async () => "",
    });
    expect(pages).toHaveLength(2);
    expect(pages.map((page) => page.status)).toEqual(["completed", "failed"]);
    expect(calls).toEqual(["https://sample.example/", "https://sample.example/next"]);
    expect(pages[1]?.error).toBe("Fetch failed");
  });

  it("filters discovered URLs through the isolated regex filter", async () => {
    const calls: string[] = [];
    await crawlWebsite("https://sample.example/", settings({ urlRegex: "/keep/" }), {
      load: async (url) => {
        calls.push(url);
        if (url.endsWith("/")) {
          return {
            html: '<html><body><a href="/keep/one">Keep</a><a href="/skip/two">Skip</a></body></html>',
            status: 200,
            finalUrl: url,
          };
        }
        return { html: "<html><body>Keep</body></html>", status: 200, finalUrl: url };
      },
      robots: async () => "",
    });
    expect(calls).toEqual(["https://sample.example/", "https://sample.example/keep/one"]);
  });

  it("follows subdomains only when enabled", async () => {
    const build = async (followSubdomains: boolean) => {
      const calls: string[] = [];
      const pages = await crawlWebsite("https://sample.example/", settings({ followSubdomains }), {
        load: async (url) => {
          calls.push(url);
          if (url === "https://sample.example/") {
            return {
              html: '<html><body><a href="https://child.sample.example/a">Child</a></body></html>',
              status: 200,
              finalUrl: url,
            };
          }
          return { html: "<html><body>Child</body></html>", status: 200, finalUrl: url };
        },
        robots: async () => "",
      });
      return { calls, pages };
    };
    const scoped = await build(false);
    expect(scoped.calls).toEqual(["https://sample.example/"]);
    expect(scoped.pages.map((page) => page.url)).toEqual(["https://sample.example/"]);
    const expanded = await build(true);
    expect(expanded.calls).toEqual(["https://sample.example/", "https://child.sample.example/a"]);
  });

  it("records robots-disallowed pages as skipped without loading them", async () => {
    const calls: string[] = [];
    const pages = await crawlWebsite("https://sample.example/", settings(), {
      robots: async () => "User-agent: *\nDisallow: /private/\n",
      load: async (url) => {
        calls.push(url);
        if (url.endsWith("/")) {
          return {
            html: '<html><body><a href="/private/a">Private</a><a href="/public">Public</a></body></html>',
            status: 200,
            finalUrl: url,
          };
        }
        return { html: "<html><body>Public</body></html>", status: 200, finalUrl: url };
      },
    });
    expect(calls).toEqual(["https://sample.example/", "https://sample.example/public"]);
    const skipped = pages.find((page) => page.url.endsWith("/private/a"));
    expect(skipped).toMatchObject({
      status: "skipped",
      failureCode: "WEBSITE_ACCESS_DENIED",
    });
  });

  it("classifies out-of-scope redirects, HTTP errors and typed failures per page", async () => {
    const pages = await crawlWebsite("https://sample.example/", settings(), {
      load: async (url) => {
        if (url.endsWith("/")) {
          return {
            html: '<html><body><a href="/redirect">Redirect</a><a href="/missing">Missing</a></body></html>',
            status: 200,
            finalUrl: url,
          };
        }
        if (url.endsWith("/redirect")) {
          return { html: "<html></html>", status: 200, finalUrl: "https://evil.example/" };
        }
        throw new ExtractionError("WEBSITE_NOT_FOUND", "HTTP 404", { httpStatus: 404 });
      },
      robots: async () => "",
    });
    const redirect = pages.find((page) => page.url.endsWith("/redirect"));
    expect(redirect).toMatchObject({ status: "failed", failureCode: "WEBSITE_BLOCKED" });
    const missing = pages.find((page) => page.url.endsWith("/missing"));
    expect(missing).toMatchObject({
      status: "failed",
      failureCode: "WEBSITE_NOT_FOUND",
      httpStatus: 404,
    });
  });

  it("terminates on cyclic navigation", async () => {
    const calls: string[] = [];
    const pages = await crawlWebsite("https://sample.example/a", settings({ maxPages: 10 }), {
      load: async (url) => {
        calls.push(url);
        if (url.endsWith("/a")) {
          return {
            html: '<html><body><a href="/b">B</a><a href="/a">A</a></body></html>',
            status: 200,
            finalUrl: url,
          };
        }
        return {
          html: '<html><body><a href="/a">A</a></body></html>',
          status: 200,
          finalUrl: url,
        };
      },
      robots: async () => "",
    });
    expect(calls).toEqual(["https://sample.example/a", "https://sample.example/b"]);
    expect(pages).toHaveLength(2);
  });

  it("records an empty HTML page as completed without inventing content", async () => {
    const pages = await crawlWebsite("https://sample.example/", settings(), {
      load: async (url) => ({
        html: "<html><body></body></html>",
        status: 200,
        finalUrl: url,
      }),
      robots: async () => "",
    });
    expect(pages[0]?.status).toBe("completed");
    expect(pages[0]?.content).toMatchObject({
      description: null,
      headings: [],
      sections: [],
      text: "",
      links: [],
      images: [],
      patterns: [],
      outgoingPages: [],
    });
  });

  it("reports all-robots-denied seed as a completed traversal with no content pages", async () => {
    const pages = await crawlWebsite("https://sample.example/", settings(), {
      robots: async () => "User-agent: *\nDisallow: /\n",
      load: async () => {
        throw new Error("Must not load");
      },
    });
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({ status: "skipped", failureCode: "WEBSITE_ACCESS_DENIED" });
  });
});
