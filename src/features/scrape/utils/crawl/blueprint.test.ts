import { describe, expect, it } from "vitest";
import type { CrawlPageContent } from "~/db/schema";
import type { CrawlStoredPage } from "~/features/scrape/types/crawl";
import { buildWebsiteBlueprint } from "./blueprint";

function page(overrides: Partial<CrawlStoredPage> & { id: string; url: string }): CrawlStoredPage {
  return {
    parentUrl: null,
    depth: 0,
    status: "completed",
    title: null,
    httpStatus: 200,
    content: null,
    error: null,
    failureCode: null,
    ...overrides,
  };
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

function navSite(count: number): CrawlStoredPage[] {
  const labels = ["Home", "Blog", "Pricing", "Docs", "About", "Contact", "Careers", "Press"];
  return Array.from({ length: count }, (_, index) => {
    const url = `https://example.test/${index === 0 ? "" : (labels[index] ?? `page-${index}`).toLowerCase()}`;
    const allUrls = Array.from({ length: count }, (__, other) =>
      other === 0
        ? "https://example.test/"
        : `https://example.test/${(labels[other] ?? `page-${other}`).toLowerCase()}`,
    );
    return page({
      id: `p${index}`,
      url,
      title: labels[index] ?? `Page ${index}`,
      depth: index === 0 ? 0 : 1,
      parentUrl: index === 0 ? null : "https://example.test/",
      content: content({
        headings: [labels[index] ?? `Page ${index}`],
        headingLevels: [{ level: 1, text: labels[index] ?? `Page ${index}` }],
        text: `${labels[index] ?? `Page ${index}`} body`,
        links: allUrls,
        outgoingPages: allUrls,
        internalLinks: allUrls,
        patterns: ["nav", "header", "footer"],
      }),
    });
  });
}

function sectionOf(markdown: string, heading: string): string {
  const start = markdown.indexOf(`\n${heading}\n`);
  if (start < 0) return "";
  const level = heading.match(/^#+/)?.[0].length ?? 2;
  const rest = markdown.slice(start + heading.length + 2);
  const boundary = rest.search(new RegExp(`\\n#{1,${level}} `));
  return boundary < 0 ? rest : rest.slice(0, boundary);
}

const OUTLINE = [
  "# Website Blueprint",
  "## Website Overview",
  "### Crawl Summary",
  "## Information Architecture",
  "### Page Inventory",
  "### Hierarchical Relationships",
  "### Shared Navigation",
  "#### Page-Specific Links",
  "## Page Templates / Patterns",
  "## Page Details",
  "## Shared Elements",
  "## Crawl Coverage",
  "### Failed & Skipped Pages",
  "## Raw Evidence Appendix",
  "## Evidence & Interpretation Boundary",
];

describe("buildWebsiteBlueprint structure", () => {
  it("emits the stable outline in order and deterministic output", () => {
    const input = {
      pages: navSite(4),
      sourceUrl: "https://example.test/",
      scope: { maxPages: 10, maxDepth: 2 },
      capturedAt: "2026-12-21T00:00:00.000Z",
    };
    const markdown = buildWebsiteBlueprint(input);
    const doc = `\n${markdown}`;
    let cursor = -1;
    for (const heading of OUTLINE) {
      const index = doc.indexOf(`\n${heading}\n`);
      expect(index, heading).toBeGreaterThan(cursor);
      cursor = index;
    }
    expect(markdown).toBe(buildWebsiteBlueprint(input));
    expect(markdown.startsWith("# Website Blueprint\n")).toBe(true);
    expect(markdown.endsWith("\n")).toBe(true);
  });

  it("handles zero, single, and ten-page inventories without inventing structure", () => {
    const empty = buildWebsiteBlueprint({ pages: [], sourceUrl: "https://example.test/" });
    expect(empty).toContain("- Discovered: 0");
    expect(empty).toContain("| Status | Page | URL | HTTP | Depth |");
    expect(empty).not.toContain("### Page: ");
    expect(empty).toContain(
      "Shared navigation could not be established: fewer than two pages carry link data.",
    );
    expect(sectionOf(empty, "## Page Templates / Patterns")).toContain(
      "No page patterns could be proven",
    );

    const single = buildWebsiteBlueprint({
      pages: navSite(1),
      sourceUrl: "https://example.test/",
      scope: { maxPages: 10, maxDepth: 2 },
    });
    expect(single).toContain("- Discovered: 1");
    expect(single).not.toContain("#### Page-Specific Links\n\n- ");

    const ten = buildWebsiteBlueprint({
      pages: navSite(10),
      sourceUrl: "https://example.test/",
      scope: { maxPages: 10, maxDepth: 2 },
    });
    expect(ten.split("\n").filter((line) => line.startsWith("| completed |"))).toHaveLength(10);
  });

  it("groups shared navigation and keeps page-specific links scoped", () => {
    const pages = navSite(4);
    if (pages[1]?.content) {
      pages[1].content = content({
        ...pages[1].content,
        outgoingPages: [
          "https://example.test/",
          "https://example.test/blog",
          "https://example.test/pricing",
          "https://example.test/docs",
          "https://example.test/blog/first-post",
        ],
        internalLinks: [
          "https://example.test/",
          "https://example.test/blog",
          "https://example.test/pricing",
          "https://example.test/docs",
          "https://example.test/blog/first-post",
        ],
      });
    }
    const markdown = buildWebsiteBlueprint({
      pages,
      sourceUrl: "https://example.test/",
      scope: { maxPages: 10, maxDepth: 2 },
    });
    const shared = sectionOf(markdown, "### Shared Navigation");
    const specific = sectionOf(markdown, "#### Page-Specific Links");
    for (const label of ["Home", "Blog", "Pricing", "Docs"]) expect(shared).toContain(label);
    expect(shared).toContain("element source (navbar, footer, sidebar)");
    expect(specific).toContain("https://example.test/blog/first-post");
    expect(specific).not.toContain("https://example.test/pricing");
  });

  it("cleans decorative counters and adjacent duplicate headings while reporting counts", () => {
    const counter = Array.from({ length: 3 }, () => "0 1 2 3 4 5 6 7 8 9").join(" ");
    const markdown = buildWebsiteBlueprint({
      pages: [
        page({
          id: "a",
          url: "https://example.test/",
          title: "Home",
          content: content({
            headings: ["Features", "Features"],
            headingLevels: [
              { level: 2, text: "Features" },
              { level: 2, text: "Features" },
            ],
            sections: [{ title: "Stats", level: 2, text: `${counter} customers served.` }],
          }),
        }),
      ],
      sourceUrl: "https://example.test/",
    });
    const details = sectionOf(markdown, "## Page Details");
    expect(details).toContain("customers served.");
    expect(details).not.toMatch(/0 1 2 3 4 5 6 7 8 9/);
    expect(details.match(/- H2: Features/g)).toHaveLength(1);
    expect(markdown).toContain("Adjacent duplicate headings removed from extracted summaries: 1.");
    expect(markdown).toContain(
      "Decorative digit runs (counters or animation) removed from section summaries: 1.",
    );
  });

  it("reports page-limit and depth-limit coverage honestly with failure reasons", () => {
    const pages = [
      ...navSite(2),
      page({
        id: "f",
        url: "https://example.test/failed",
        depth: 1,
        status: "failed",
        httpStatus: 500,
        error: "HTTP 500",
      }),
      page({
        id: "s",
        url: "https://example.test/skipped",
        depth: 1,
        status: "skipped",
        httpStatus: null,
        error: "Disallowed by robots.txt.",
      }),
    ];
    const pageLimited = buildWebsiteBlueprint({
      pages,
      sourceUrl: "https://example.test/",
      scope: { maxPages: 4, maxDepth: 5 },
    });
    expect(pageLimited).toContain(
      "The page limit was reached before the depth limit, so deeper links were not followed.",
    );
    expect(pageLimited).toContain("- Failed: 1");
    expect(pageLimited).toContain("- Skipped: 1");
    const failedSection = sectionOf(pageLimited, "### Failed & Skipped Pages");
    expect(failedSection).toContain("failed: https://example.test/failed, HTTP 500");
    expect(failedSection).toContain(
      "skipped: https://example.test/skipped, Disallowed by robots.txt.",
    );

    const depthLimited = buildWebsiteBlueprint({
      pages: navSite(2).map((row) => ({ ...row, depth: 2 })),
      sourceUrl: "https://example.test/",
      scope: { maxPages: 20, maxDepth: 2 },
    });
    expect(depthLimited).toContain("The depth limit was reached during the crawl.");
    expect(depthLimited).not.toContain("The page limit was reached before the depth limit");
  });

  it("escapes table cells, newlines, and untrusted HTML in generated Markdown", () => {
    const markdown = buildWebsiteBlueprint({
      pages: [
        page({
          id: "a",
          url: "https://example.test/a|b",
          title: "A | B\n<script>alert(1)</script>",
          error: "<img src=x onerror=alert(1)>",
          content: content({
            description: "<b>Description</b>",
            headings: ["<script>heading()</script>"],
            headingLevels: [{ level: 2, text: "<script>heading()</script>" }],
            sections: [
              {
                title: "Section <img src=x>",
                level: 2,
                text: "Body <script>alert(1)</script> with text.",
              },
            ],
          }),
        }),
      ],
      sourceUrl: "https://example.test/",
    });
    expect(markdown).toContain("A \\| B");
    const inventory = markdown.split("### Page Inventory")[1];
    expect(inventory).toContain("| completed | A \\| B &lt;script&gt;alert(1)&lt;/script&gt; |");
    expect(markdown).not.toContain("<script>");
    expect(markdown).not.toContain("<img src=x");
    expect(markdown).toContain("&lt;script&gt;heading()&lt;/script&gt;");
    expect(markdown).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("does not fabricate pages, relationships, summaries, or claim full-site coverage", () => {
    const markdown = buildWebsiteBlueprint({
      pages: navSite(2),
      sourceUrl: "https://example.test/",
      scope: { maxPages: 10, maxDepth: 2 },
    });
    expect(markdown).not.toMatch(/reusable React component/i);
    expect(markdown).not.toMatch(/user journey/i);
    expect(markdown).not.toMatch(/entire website (was )?(fully )?analy[sz]ed/i);
    expect(markdown).toContain("## Evidence & Interpretation Boundary");
    expect(markdown).toContain("No architecture or component claims are included.");
  });
});
