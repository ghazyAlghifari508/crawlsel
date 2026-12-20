import type { CrawlPageContent } from "~/db/schema";
import type { CrawlStoredPage } from "~/features/scrape/types/crawl";
import { CRAWL_CONTENT_LIMITS } from "~/features/scrape/types/limits";
import {
  type BlueprintHeading,
  cleanDecorativeDigitRuns,
  dedupeHeadings,
  describePage,
  sectionSentences,
} from "./blueprint-content";
import { escapeMarkdownCell, sanitizeMarkdownText } from "./sanitize";

export interface PageDetailCleanup {
  removedHeadingDuplicates: number;
  removedDecorativeRuns: number;
}

function inline(value: string): string {
  return sanitizeMarkdownText(value);
}

function headingRows(content: CrawlPageContent): BlueprintHeading[] {
  return content.headingLevels ?? content.headings.map((text) => ({ level: null, text }));
}

function bounded(items: ReadonlyArray<string>): string[] {
  return items.slice(0, CRAWL_CONTENT_LIMITS.blueprintListMaxItems);
}

function fullPageLabel(row: CrawlStoredPage): string {
  return row.title?.trim() ? row.title.trim() : row.url;
}

/**
 * Renders the readable Page Details block for one page from persisted crawl
 * data only. Untrusted text is escaped before entering Markdown output.
 */
export function renderPageDetails(
  row: CrawlStoredPage,
  crawledUrls: ReadonlySet<string>,
  cleanup: PageDetailCleanup,
): string[] {
  const lines: string[] = [];
  lines.push(`### Page: ${escapeMarkdownCell(fullPageLabel(row))}`);
  lines.push("");
  lines.push(`- URL: ${inline(row.url)}`);
  lines.push(`- Status: ${row.status}`);
  if (row.httpStatus !== null) lines.push(`- HTTP: ${row.httpStatus}`);
  lines.push(`- Parent: ${row.parentUrl ? inline(row.parentUrl) : "Starting page"}`);
  lines.push(`- Depth: ${row.depth}`);
  if (row.error) lines.push(`- Error: ${inline(row.error)}`);

  const content = row.content;
  if (!content) {
    lines.push("- Content: not available for this status.");
    lines.push("");
    return lines;
  }

  const description = describePage(content);
  lines.push(
    description
      ? `- Description (${description.source === "meta" ? "meta description" : "derived from content"}): ${escapeMarkdownCell(description.text)}`
      : "- Description: not available",
  );

  const { headings, removedDuplicates } = dedupeHeadings(headingRows(content));
  cleanup.removedHeadingDuplicates += removedDuplicates;
  if (headings.length === 0) {
    lines.push("- Headings: no observed headings.");
  } else {
    const shallowest = Math.min(
      ...headings.map((heading) => (typeof heading.level === "number" ? heading.level : 1)),
    );
    lines.push("- Headings:");
    for (const heading of headings) {
      const level = typeof heading.level === "number" ? heading.level : shallowest;
      const indent = "  ".repeat(Math.max(0, level - shallowest));
      lines.push(`${indent}- H${level}: ${inline(heading.text)}`);
    }
  }

  const sections = content.sections ?? [];
  if (sections.length > 0) {
    lines.push("- Content sections:");
    for (const section of sections) {
      const title = section.title ? inline(section.title) : "(Untitled)";
      const level = section.level === null ? "" : ` H${section.level}`;
      const cleaned = cleanDecorativeDigitRuns(section.text);
      cleanup.removedDecorativeRuns += cleaned.removedRuns;
      lines.push(`  - ${title}${level}`);
      for (const sentence of sectionSentences(section.text)) {
        lines.push(`    - ${inline(sentence)}`);
      }
    }
  } else if (content.text) {
    const cleaned = cleanDecorativeDigitRuns(content.text);
    cleanup.removedDecorativeRuns += cleaned.removedRuns;
    lines.push("- Content sections:");
    for (const sentence of sectionSentences(content.text)) {
      lines.push(`  - ${inline(sentence)}`);
    }
  } else {
    lines.push("- Content sections: no observed text.");
  }

  const internal = content.internalLinks ?? content.links;
  const external = content.externalLinks ?? [];
  const crawled = internal.filter((url) => crawledUrls.has(url));
  lines.push("- Relevant links:");
  lines.push(`  - Pages in crawl (${crawled.length})`);
  for (const url of bounded(crawled)) lines.push(`    - ${inline(url)}`);
  lines.push(`  - External (${external.length})`);
  for (const url of bounded(external)) lines.push(`    - ${inline(url)}`);

  if (content.images.length > 0) {
    lines.push("- Assets:");
    lines.push(`  - Images (${content.images.length})`);
    for (const image of bounded(content.images)) lines.push(`    - ${inline(image)}`);
  } else {
    lines.push("- Assets: no observed images.");
  }

  lines.push(
    `- Observed HTML elements: ${
      content.patterns.length > 0 ? inline(content.patterns.join(", ")) : "none"
    }`,
  );
  lines.push("");
  return lines;
}
