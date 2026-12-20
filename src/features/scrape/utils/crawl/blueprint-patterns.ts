import type { CrawlStoredPage } from "~/features/scrape/types/crawl";

const SHARED_ELEMENT_TAGS = ["nav", "header", "footer"] as const;

type SharedElementTag = (typeof SHARED_ELEMENT_TAGS)[number];

export interface PageTemplatePattern {
  signature: string;
  pages: string[];
  identicalHeadingText: boolean;
}

export interface SharedElementEvidence {
  tag: SharedElementTag;
  pages: string[];
}

function headingSignature(levels: number[]): string {
  return levels.length > 0 ? levels.map((level) => `h${level}`).join(" > ") : "";
}

/** Groups pages by heading skeleton; a template needs at least two pages. */
export function derivePagePatterns(pages: ReadonlyArray<CrawlStoredPage>): PageTemplatePattern[] {
  const rows = pages
    .filter((row) => row.status === "completed" && row.content !== null)
    .filter((row) => (row.content?.headingLevels ?? []).length > 0);
  const groups = new Map<string, CrawlStoredPage[]>();
  for (const row of rows) {
    const levels = (row.content?.headingLevels ?? []).map((heading) => heading.level);
    const signature = headingSignature(levels);
    const group = groups.get(signature);
    if (group) group.push(row);
    else groups.set(signature, [row]);
  }
  const patterns: PageTemplatePattern[] = [];
  for (const [signature, group] of groups) {
    if (group.length < 2) continue;
    const outlines = group.map((row) =>
      (row.content?.headingLevels ?? [])
        .map((heading) => heading.text.trim().toLowerCase())
        .join("|"),
    );
    patterns.push({
      signature,
      pages: group.map((row) => row.url).sort(),
      identicalHeadingText: outlines.every((outline) => outline === outlines[0]),
    });
  }
  return patterns.sort(
    (a, b) => a.signature.localeCompare(b.signature) || a.pages[0].localeCompare(b.pages[0]),
  );
}

/** Reports HTML tags observed on more than one page, never inferred components. */
export function deriveSharedElements(
  pages: ReadonlyArray<CrawlStoredPage>,
): SharedElementEvidence[] {
  const rows = pages.filter((row) => row.status === "completed" && row.content !== null);
  const evidence: SharedElementEvidence[] = [];
  for (const tag of SHARED_ELEMENT_TAGS) {
    const observed = rows.filter((row) => (row.content?.patterns ?? []).includes(tag));
    if (observed.length < 2) continue;
    evidence.push({ tag, pages: observed.map((row) => row.url).sort() });
  }
  return evidence;
}
