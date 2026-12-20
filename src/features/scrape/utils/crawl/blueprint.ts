import type { CrawlBlueprintScope, CrawlStoredPage } from "~/features/scrape/types/crawl";
import { CRAWL_CONTENT_LIMITS } from "~/features/scrape/types/limits";
import { deriveCoverage } from "./blueprint-coverage";
import { type BlueprintNavigation, deriveSharedNavigation } from "./blueprint-nav";
import { type PageDetailCleanup, renderPageDetails } from "./blueprint-page-details";
import { derivePagePatterns, deriveSharedElements } from "./blueprint-patterns";
import { buildCrawlRelations, shortCrawlLabel } from "./relations";
import { escapeMarkdownCell, sanitizeMarkdownText } from "./sanitize";

export interface BuildBlueprintInput {
  pages: ReadonlyArray<CrawlStoredPage>;
  sourceUrl: string;
  scope?: CrawlBlueprintScope;
  capturedAt?: string;
  domain?: string;
}

function inline(value: string): string {
  return sanitizeMarkdownText(value);
}

function pageLabel(row: CrawlStoredPage): string {
  return row.title?.trim() ? row.title.trim() : row.url;
}

function safeDomain(sourceUrl: string): string {
  try {
    return new URL(sourceUrl).hostname.toLowerCase();
  } catch {
    return sourceUrl;
  }
}

function pageByUrl(
  pages: ReadonlyArray<CrawlStoredPage>,
  url: string,
): CrawlStoredPage | undefined {
  return pages.find((row) => row.url === url);
}

function overview(input: BuildBlueprintInput, domain: string, lines: string[]): void {
  lines.push("## Website Overview", "");
  lines.push(`- Source URL: ${inline(input.sourceUrl)}`);
  lines.push(`- Domain: ${inline(domain)}`);
  if (input.capturedAt) lines.push(`- Captured at: ${inline(input.capturedAt)}`);
  if (input.scope) {
    const filter = input.scope.urlRegex
      ? `, filter: \`${inline(input.scope.urlRegex).replace(/`/g, "'")}\``
      : "";
    lines.push(
      `- Scope: max ${input.scope.maxPages} pages, depth ${input.scope.maxDepth}${input.scope.followSubdomains ? ", including subdomains" : ""}${filter}`,
    );
  } else {
    lines.push("- Scope: based on stored results");
  }
  const coverage = deriveCoverage(input.pages, input.scope);
  lines.push("", "### Crawl Summary", "");
  lines.push(`- Discovered: ${coverage.discovered}`);
  lines.push(`- Completed: ${coverage.completed}`);
  lines.push(`- Skipped: ${coverage.skipped}`);
  lines.push(`- Failed: ${coverage.failed}`);
  if (coverage.queued > 0) lines.push(`- Pending: ${coverage.queued}`);
  lines.push("");
}

function informationArchitecture(
  pages: ReadonlyArray<CrawlStoredPage>,
  lines: string[],
  shared: BlueprintNavigation,
): void {
  lines.push("## Information Architecture", "", "### Page Inventory", "");
  lines.push("| Status | Page | URL | HTTP | Depth |");
  lines.push("| --- | --- | --- | --- | --- |");
  for (const row of pages) {
    lines.push(
      `| ${row.status} | ${escapeMarkdownCell(pageLabel(row))} | ${escapeMarkdownCell(row.url)} | ${row.httpStatus ?? "-"} | ${row.depth} |`,
    );
  }
  lines.push("");

  const relations = buildCrawlRelations(pages);
  lines.push("### Hierarchical Relationships", "");
  if (relations.primaryEdges.length === 0) {
    lines.push("No parent-child relationships were observed between stored pages.");
  } else {
    for (const edge of relations.primaryEdges) {
      const from = shortCrawlLabel(pageByUrl(pages, edge.from)?.title ?? null, edge.from);
      const to = shortCrawlLabel(pageByUrl(pages, edge.to)?.title ?? null, edge.to);
      lines.push(`- ${inline(from)} -> ${inline(to)}`);
    }
  }
  lines.push("");

  lines.push("### Shared Navigation", "");
  if (shared.shared.length === 0) {
    lines.push(
      shared.linkSources.length < 2
        ? "Shared navigation could not be established: fewer than two pages carry link data."
        : "No link appeared on every page carrying link data.",
    );
  } else {
    lines.push(
      `The following links were observed on ${shared.linkSources.length} pages carrying link data. The crawler does not record the element source (navbar, footer, sidebar), so this group is repeated links rather than a verified component specification.`,
    );
    lines.push("");
    for (const target of shared.shared) {
      lines.push(`- ${escapeMarkdownCell(target.label)}: ${inline(target.url)}`);
    }
  }
  lines.push("", "#### Page-Specific Links", "");
  if (shared.pageSpecific.length === 0) {
    lines.push("No page-specific links outside the shared navigation.");
  } else {
    for (const edge of shared.pageSpecific) {
      lines.push(`- ${inline(edge.from)} -> ${inline(edge.to)}`);
    }
  }
  lines.push("");
}

function pagePatterns(pages: ReadonlyArray<CrawlStoredPage>, lines: string[]): void {
  const patterns = derivePagePatterns(pages);
  lines.push("## Page Templates / Patterns", "");
  if (patterns.length === 0) {
    lines.push("No page patterns could be proven from the crawl data. No template was guessed.");
    lines.push("");
    return;
  }
  lines.push(
    "Patterns below come from similar heading structure across pages. This is layout-skeleton evidence, not a claim of reusable components.",
    "",
  );
  for (const pattern of patterns) {
    lines.push(
      `- Heading structure \`${pattern.signature}\` on ${pattern.pages.length} pages${pattern.identicalHeadingText ? " with identical heading text" : ""}:`,
    );
    for (const url of pattern.pages) {
      const label = shortCrawlLabel(pageByUrl(pages, url)?.title ?? null, url);
      lines.push(`  - ${inline(label)}: ${inline(url)}`);
    }
  }
  lines.push("");
}

function sharedElements(pages: ReadonlyArray<CrawlStoredPage>, lines: string[]): void {
  const evidence = deriveSharedElements(pages);
  lines.push("## Shared Elements", "");
  if (evidence.length === 0) {
    lines.push("No shared HTML elements were observed on more than one page.");
    lines.push("");
    return;
  }
  lines.push(
    "The following elements were observed on more than one page. The crawler records tag presence, not the content inside them.",
    "",
  );
  for (const item of evidence) {
    lines.push(`### ${item.tag}`, "");
    lines.push(`- Observed on ${item.pages.length} pages:`);
    for (const url of item.pages.slice(0, CRAWL_CONTENT_LIMITS.blueprintListMaxItems)) {
      lines.push(`  - ${inline(url)}`);
    }
    lines.push("");
  }
}

function coverageSection(
  pages: ReadonlyArray<CrawlStoredPage>,
  scope: CrawlBlueprintScope | undefined,
  cleanup: PageDetailCleanup,
  lines: string[],
): void {
  const coverage = deriveCoverage(pages, scope);
  lines.push("## Crawl Coverage", "");
  lines.push(
    `- Observed pages: ${coverage.discovered} (completed ${coverage.completed}, skipped ${coverage.skipped}, failed ${coverage.failed}).`,
  );
  if (coverage.minDepth !== null && coverage.maxDepth !== null) {
    lines.push(`- Observed depth: ${coverage.minDepth}–${coverage.maxDepth}.`);
  }
  if (scope) {
    lines.push(`- Crawl limits: max ${scope.maxPages} pages, depth ${scope.maxDepth}.`);
    if (coverage.stoppedByPageLimit) {
      lines.push(
        "- The page limit was reached before the depth limit, so deeper links were not followed. This result is not an analysis of the entire website.",
      );
    } else if (coverage.depthLimitReached) {
      lines.push("- The depth limit was reached during the crawl.");
    }
  } else {
    lines.push(
      "- Crawl limits are not available for this stored result; the numbers above reflect only the stored pages.",
    );
  }
  lines.push(
    "- Pages restricted by the crawler are recorded as skipped; retrieval failures are recorded as failed.",
  );
  if (cleanup.removedHeadingDuplicates > 0) {
    lines.push(
      `- Adjacent duplicate headings removed from extracted summaries: ${cleanup.removedHeadingDuplicates}. Distant repeats were kept.`,
    );
  }
  if (cleanup.removedDecorativeRuns > 0) {
    lines.push(
      `- Decorative digit runs (counters or animation) removed from section summaries: ${cleanup.removedDecorativeRuns}.`,
    );
  }
  lines.push("", "### Failed & Skipped Pages", "");
  const problematic = pages.filter((row) => row.status === "failed" || row.status === "skipped");
  if (problematic.length === 0) {
    lines.push("No pages failed or were skipped.");
  } else {
    for (const row of problematic) {
      lines.push(
        `- ${row.status}: ${inline(row.url)}, ${row.error ? escapeMarkdownCell(row.error) : "no details"}`,
      );
    }
  }
  lines.push("");
}

function rawEvidence(pages: ReadonlyArray<CrawlStoredPage>, lines: string[]): void {
  lines.push("## Raw Evidence Appendix", "");
  lines.push(
    "Complete evidence observed on each page before grouping. This appendix is kept for inspection; the sections above are grouped summaries.",
    "",
  );
  for (const row of pages) {
    lines.push(`### ${escapeMarkdownCell(pageLabel(row))}`, "");
    lines.push(`- URL: ${inline(row.url)}`);
    lines.push(`- Status: ${row.status}`);
    if (row.httpStatus !== null) lines.push(`- HTTP: ${row.httpStatus}`);
    lines.push(`- Parent: ${row.parentUrl ? inline(row.parentUrl) : "Starting page"}`);
    lines.push(`- Depth: ${row.depth}`);
    if (row.error) lines.push(`- Error: ${inline(row.error)}`);
    const content = row.content;
    if (!content) {
      lines.push("- Content: not available for this status.", "");
      continue;
    }
    const outgoing = content.outgoingPages ?? content.links;
    lines.push(`- Outgoing pages (${outgoing.length})`);
    for (const url of outgoing) lines.push(`  - ${inline(url)}`);
    const external = content.externalLinks ?? [];
    lines.push(`- External links (${external.length})`);
    for (const url of external) lines.push(`  - ${inline(url)}`);
    lines.push(`- Images (${content.images.length})`);
    for (const image of content.images) lines.push(`  - ${inline(image)}`);
    lines.push(
      `- Observed HTML elements: ${content.patterns.length > 0 ? escapeMarkdownCell(content.patterns.join(", ")) : "none"}`,
    );
    lines.push(
      `- Description: ${content.description ? escapeMarkdownCell(content.description) : "not available"}`,
    );
    lines.push("");
  }
}

/** Generates the deterministic `website-blueprint.md` document from stored crawl rows. */
export function buildWebsiteBlueprint(input: BuildBlueprintInput): string {
  const domain = input.domain ?? safeDomain(input.sourceUrl);
  const shared = deriveSharedNavigation(input.pages);
  const cleanup: PageDetailCleanup = {
    removedHeadingDuplicates: 0,
    removedDecorativeRuns: 0,
  };
  const lines: string[] = ["# Website Blueprint", ""];
  overview(input, domain, lines);
  informationArchitecture(input.pages, lines, shared);
  pagePatterns(input.pages, lines);
  lines.push("## Page Details", "");
  const crawledUrls = new Set(
    input.pages.filter((row) => row.status === "completed").map((row) => row.url),
  );
  for (const row of input.pages) {
    lines.push(...renderPageDetails(row, crawledUrls, cleanup));
  }
  sharedElements(input.pages, lines);
  coverageSection(input.pages, input.scope, cleanup, lines);
  rawEvidence(input.pages, lines);
  lines.push("## Evidence & Interpretation Boundary", "");
  lines.push(
    "This document contains observed crawl data. Parent-child relationships represent discovered links, not an inferred browsing path. Page patterns are written only when heading structure actually matches. No architecture or component claims are included.",
  );
  lines.push("");
  return `${lines.join("\n").trim()}\n`;
}
