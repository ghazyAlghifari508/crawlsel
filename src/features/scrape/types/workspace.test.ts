import { describe, expect, it } from "vitest";
import {
  getRememberedScrapeMode,
  parseScrapeWorkspaceSearch,
  resolveScrapeWorkspaceMode,
  saveRememberedScrapeMode,
  scrapeWorkspacePath,
  toScrapeWorkspaceSearchParams,
} from "~/features/scrape/types/workspace";

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  };
}

describe("workspace mode contract", () => {
  it("keeps Generate DESIGN.md as the default when nothing valid is selected", () => {
    expect(resolveScrapeWorkspaceMode(parseScrapeWorkspaceSearch({}))).toBe("design");
    expect(resolveScrapeWorkspaceMode(parseScrapeWorkspaceSearch({ mode: "unknown" }))).toBe(
      "design",
    );
    expect(resolveScrapeWorkspaceMode(parseScrapeWorkspaceSearch({ mode: 42 }))).toBe("design");
  });

  it("accepts every supported mode and preserves an explicit selection", () => {
    for (const mode of ["crawl", "design", "html", "images"] as const) {
      expect(parseScrapeWorkspaceSearch({ mode })).toEqual({ mode });
      expect(resolveScrapeWorkspaceMode({ mode })).toBe(mode);
    }
    expect(parseScrapeWorkspaceSearch(null)).toEqual({});
    expect(parseScrapeWorkspaceSearch("design")).toEqual({});
  });

  it("carries a URL and mode-specific options through the search contract", () => {
    const search = parseScrapeWorkspaceSearch({
      mode: "design",
      url: "https://example.com/pricing",
      viewport: "mobile",
      theme: "dark",
    });
    expect(search).toEqual({
      mode: "design",
      url: "https://example.com/pricing",
      viewport: "mobile",
      theme: "dark",
    });
    expect(scrapeWorkspacePath(search)).toBe(
      "/scrape?mode=design&url=https%3A%2F%2Fexample.com%2Fpricing&viewport=mobile&theme=dark",
    );
    expect(toScrapeWorkspaceSearchParams(search)).toMatchObject({ viewport: "mobile" });
  });

  it("coerces a numeric crawl page limit and drops invalid search values", () => {
    expect(parseScrapeWorkspaceSearch({ mode: "crawl", maxPages: "25" })).toEqual({
      mode: "crawl",
      maxPages: 25,
    });
    expect(
      parseScrapeWorkspaceSearch({
        url: "   ",
        maxPages: 0,
        viewport: "watch",
        theme: "sepia",
      }),
    ).toEqual({});
    expect(parseScrapeWorkspaceSearch({ maxPages: 51 })).toEqual({});
    expect(scrapeWorkspacePath({})).toBe("/scrape");
  });

  it("remembers the mode for the session and ignores unreadable storage", () => {
    const storage = memoryStorage();
    expect(getRememberedScrapeMode(storage)).toBeNull();
    saveRememberedScrapeMode("images", storage);
    expect(getRememberedScrapeMode(storage)).toBe("images");

    storage.setItem("crawlsel:scrape-mode", "bogus");
    expect(getRememberedScrapeMode(storage)).toBeNull();

    const blocked: Storage = {
      ...memoryStorage(),
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(getRememberedScrapeMode(blocked)).toBeNull();
    expect(() => saveRememberedScrapeMode("html", blocked)).not.toThrow();
  });
});
