import { describe, expect, it } from "vitest";
import { CRAWL_CONTENT_LIMITS } from "~/features/scrape/types/limits";
import { crawlSettingsSchema } from "~/features/scrape/types/request";
import { extractStructuredPage } from "./extract";

function extract(
  html: string,
  overrides: Record<string, unknown> = {},
  finalUrl = "https://sample.example/",
) {
  return extractStructuredPage({
    html,
    finalUrl,
    seed: "https://sample.example/",
    settings: crawlSettingsSchema.parse(overrides),
  });
}

describe("structured crawl extraction", () => {
  it("decodes HTML entities in text, headings, and titles", () => {
    const result = extract(
      "<html><head><title>A &amp; B</title></head><body><main><h1>Harga &lt;Murah&gt;</h1><p>Diskon &quot;50%&quot; &amp; gratis &copy; 2024</p></main></body></html>",
      { maxDepth: 0 },
    );
    expect(result.title).toBe("A & B");
    expect(result.content.text).not.toContain("&amp;");
    expect(result.content.text).not.toContain("&lt;");
    expect(result.content.text).toContain("&");
    expect(result.content.headings.join(" ")).toContain("<Murah>");
  });

  it("preserves heading levels and builds sections from heading boundaries", () => {
    const result = extract(
      "<html><body><main><h1>Pricing</h1><p>Choose a plan</p><h2>Plans</h2><p>Starter Pro</p><h2>FAQ</h2><p>How to pay?</p></main></body></html>",
    );
    expect(result.content.headings).toEqual(["Pricing", "Plans", "FAQ"]);
    expect(result.content.headingLevels).toEqual([
      { level: 1, text: "Pricing" },
      { level: 2, text: "Plans" },
      { level: 2, text: "FAQ" },
    ]);
    expect(result.content.sections?.map((section) => section.title)).toEqual([
      "Pricing",
      "Plans",
      "FAQ",
    ]);
    expect(result.content.sections?.[1]?.text).toContain("Starter");
    expect(result.content.sections?.[2]?.text).toContain("How to pay?");
  });

  it("falls back to one untitled section when there are no headings", () => {
    const result = extract("<html><body><main><p>Just body text.</p></main></body></html>");
    expect(result.content.sections).toEqual([
      { title: null, level: null, text: "Just body text." },
    ]);
  });

  it("splits internal and external links and strips fragments and duplicates", () => {
    const result = extract(
      '<html><body><main><a href="/pricing">Pricing</a><a href="/pricing#plans">Again</a><a href="https://luar.example.net/x">Luar</a><a href="mailto:test@example.com">Mail</a></main></body></html>',
    );
    expect(result.content.outgoingPages).toEqual(["https://sample.example/pricing"]);
    expect(result.content.internalLinks).toEqual(["https://sample.example/pricing"]);
    expect(result.content.externalLinks).toEqual(["https://luar.example.net/x"]);
    expect(result.content.links).toContain("https://sample.example/pricing");
    expect(result.content.links).not.toContain("mailto:test@example.com");
    expect(result.content.links.filter((url) => url.includes("/pricing"))).toHaveLength(1);
  });

  it("reads descriptions regardless of attribute order and supports og fallback", () => {
    const reversed = extract(
      '<html><head><meta content="Deskripsi &amp; ringkas" name="description"></head><body><main><p>Isi</p></main></body></html>',
    );
    expect(reversed.content.description).toBe("Deskripsi & ringkas");
    const og = extract(
      '<html><head><meta property="og:description" content="OG description"></head><body><main><p>Isi</p></main></body></html>',
    );
    expect(og.content.description).toBe("OG description");
  });

  it("prefers main content when mainContentOnly is enabled and respects the toggle", () => {
    const html =
      '<html><body><nav>Promo navigation</nav><div role="main"><h1>Main content</h1><p>Important body</p></div><footer>Footer</footer></body></html>';
    const mainOnly = extract(html, { mainContentOnly: true });
    expect(mainOnly.content.text).toContain("Important body");
    expect(mainOnly.content.text).not.toContain("Promo navigation");
    expect(mainOnly.content.text).not.toContain("Footer");
    const full = extract(html, { mainContentOnly: false });
    expect(full.content.text).toContain("Promo navigation");
    expect(full.content.text).toContain("Footer");
  });

  it("keeps outgoing pages for discovery while honoring includeLinks and includeImages", () => {
    const html =
      '<html><body><nav><a href="/next">Next</a></nav><main><img src="/logo.png"><a href="https://outside.example/">Out</a></main></body></html>';
    const result = extract(html, { includeLinks: false, includeImages: false });
    expect(result.content.outgoingPages).toEqual(["https://sample.example/next"]);
    expect(result.content.links).toEqual([]);
    expect(result.content.internalLinks).toEqual([]);
    expect(result.content.externalLinks).toEqual([]);
    expect(result.content.images).toEqual([]);
    const included = extract(html, { includeLinks: true, includeImages: true });
    expect(included.content.images).toEqual(["https://sample.example/logo.png"]);
    expect(included.content.links).toEqual([
      "https://sample.example/next",
      "https://outside.example/",
    ]);
  });

  it("records observed structural tags and strips script/style text", () => {
    const result = extract(
      "<html><body><header><nav>Nav</nav></header><main><form><table><tr><td>Cell</td></tr></table></form><script>const secret = 1;</script><style>.x{color:red}</style><p>Text</p></main><footer>Foot</footer></body></html>",
      { mainContentOnly: false },
    );
    expect(result.content.patterns).toEqual(["nav", "header", "footer", "form", "table"]);
    expect(result.content.text).not.toContain("secret");
    expect(result.content.text).not.toContain("color:red");
    expect(result.content.text).toContain("Text");
  });

  it("enforces bounded text, metadata, headings, sections, links, and images", () => {
    const manyHeadings = Array.from(
      { length: CRAWL_CONTENT_LIMITS.headings + 20 },
      (_, index) => `<h2>Heading ${index} ${"h".repeat(10)}</h2><p>${"x".repeat(200)}</p>`,
    ).join("");
    const manyLinks = Array.from(
      { length: CRAWL_CONTENT_LIMITS.links + 30 },
      (_, index) => `<a href="/page-${index}">Link ${index}</a>`,
    ).join("");
    const manyImages = Array.from(
      { length: CRAWL_CONTENT_LIMITS.images + 10 },
      (_, index) => `<img src="/image-${index}.png">`,
    ).join("");
    const result = extract(
      `<html><head><title>${"t".repeat(400)}</title><meta name="description" content="${"d".repeat(3000)}"></head><body><main>${manyHeadings}${manyLinks}${manyImages}<p>${"w".repeat(20_000)}</p></main></body></html>`,
      {
        maxPages: 50,
        maxDepth: 5,
        includeLinks: true,
        includeImages: true,
        mainContentOnly: true,
      },
    );
    expect(result.title?.length).toBeLessThanOrEqual(300);
    expect(result.content.description?.length).toBeLessThanOrEqual(
      CRAWL_CONTENT_LIMITS.descriptionChars,
    );
    expect(result.content.headings.length).toBeLessThanOrEqual(CRAWL_CONTENT_LIMITS.headings);
    expect(result.content.sections?.length).toBeLessThanOrEqual(CRAWL_CONTENT_LIMITS.sections);
    expect(result.content.text.length).toBeLessThanOrEqual(CRAWL_CONTENT_LIMITS.textChars);
    expect(result.content.links.length).toBeLessThanOrEqual(CRAWL_CONTENT_LIMITS.links);
    expect(result.content.outgoingPages?.length).toBeLessThanOrEqual(
      CRAWL_CONTENT_LIMITS.internalLinks,
    );
    expect(result.content.images.length).toBeLessThanOrEqual(CRAWL_CONTENT_LIMITS.images);
    for (const section of result.content.sections ?? []) {
      expect(section.text.length).toBeLessThanOrEqual(CRAWL_CONTENT_LIMITS.sectionTextChars);
    }
  });

  it("ignores credentials and unsupported URL schemes in page references", () => {
    const result = extract(
      '<html><body><main><a href="https://user:pass@sample.example/a">Cred</a><a href="javascript:alert(1)">JS</a><a href="data:text/html,hi">Data</a><img src="https://user:pass@sample.example/a.png"></main></body></html>',
      {},
      "https://sample.example/",
    );
    expect(result.content.links).toEqual([]);
    expect(result.content.images).toEqual([]);
  });
});
