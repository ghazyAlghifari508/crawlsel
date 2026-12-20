import type { CrawlPageContent } from "~/db/schema";
import { CRAWL_CONTENT_LIMITS } from "~/features/scrape/types/limits";

export interface BlueprintHeading {
  level: number | null;
  text: string;
}

export interface HeadingCleanup {
  headings: BlueprintHeading[];
  removedDuplicates: number;
}

type DescriptionSource = "meta" | "content";

export interface PageDescription {
  text: string;
  source: DescriptionSource;
}

export interface DecorativeCleanup {
  text: string;
  removedRuns: number;
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function isLadder(digits: number[]): boolean {
  let step: number | null = null;
  for (let index = 1; index < digits.length; index += 1) {
    const diff = (digits[index] ?? 0) - (digits[index - 1] ?? 0);
    if (Math.abs(diff) !== 1) return false;
    if (step === null) step = diff;
    else if (step !== diff) return false;
  }
  return step !== null;
}

function isCyclingCounter(digits: number[]): boolean {
  if (digits.length < CRAWL_CONTENT_LIMITS.blueprintDigitCycleMinTokens) return false;
  const counts = new Array<number>(10).fill(0);
  for (const digit of digits) counts[digit] = (counts[digit] ?? 0) + 1;
  return counts.every((count) => count >= 2);
}

function isDecorativeDigitRun(tokens: string[]): boolean {
  if (tokens.length < CRAWL_CONTENT_LIMITS.blueprintDigitLadderMinTokens) return false;
  const digits = tokens.map(Number);
  return isLadder(digits) || isCyclingCounter(digits);
}

/**
 * Removes decorative digit runs (ladders and cycling counters) from extracted
 * text while preserving ordered lists, multi-digit numbers, and words with
 * digits. The removed run count is returned for coverage honesty.
 */
export function cleanDecorativeDigitRuns(value: string): DecorativeCleanup {
  const words = value.split(/\s+/).filter((word) => word.length > 0);
  const kept: string[] = [];
  let run: string[] = [];
  let removedRuns = 0;
  const flush = () => {
    if (run.length === 0) return;
    if (isDecorativeDigitRun(run)) removedRuns += 1;
    else kept.push(...run);
    run = [];
  };
  for (const word of words) {
    if (/^[0-9]$/.test(word)) {
      run.push(word);
      continue;
    }
    flush();
    kept.push(word);
  }
  flush();
  return { text: normalizeWhitespace(kept.join(" ")), removedRuns };
}

/** Drops adjacent headings that share level and text. */
export function dedupeHeadings(headings: ReadonlyArray<BlueprintHeading>): HeadingCleanup {
  const kept: BlueprintHeading[] = [];
  let removedDuplicates = 0;
  for (const heading of headings) {
    const previous = kept.at(-1);
    if (
      previous &&
      previous.level === heading.level &&
      normalizeWhitespace(previous.text).toLowerCase() ===
        normalizeWhitespace(heading.text).toLowerCase()
    ) {
      removedDuplicates += 1;
      continue;
    }
    kept.push(heading);
  }
  return { headings: kept, removedDuplicates };
}

function truncateAtWordBoundary(value: string, max: number): string {
  if (value.length <= max) return value;
  const slice = value.slice(0, max);
  const lastSpace = slice.lastIndexOf(" ");
  if (lastSpace < max * 0.6) return `${slice.trimEnd()}…`;
  return `${slice.slice(0, lastSpace).trimEnd()}…`;
}

function firstSentence(value: string): string {
  const match = value.match(/^[\s\S]*?[.!?](?:\s|$)/);
  return match ? match[0].trim() : value.trim();
}

/**
 * Builds a short page description from observed content only. Meta description
 * wins when published; otherwise the first heading and first section sentence
 * are quoted with their derived source recorded.
 */
export function describePage(content: CrawlPageContent): PageDescription | null {
  const meta = normalizeWhitespace(content.description ?? "");
  if (meta) {
    return {
      text: truncateAtWordBoundary(meta, CRAWL_CONTENT_LIMITS.blueprintDescriptionChars),
      source: "meta",
    };
  }
  const section = content.sections?.find((row) => row.text.trim().length > 0);
  if (!section) return null;
  const body = cleanDecorativeDigitRuns(section.text).text;
  const lead = section.title ? `${section.title}. ${firstSentence(body)}` : firstSentence(body);
  const text = truncateAtWordBoundary(
    normalizeWhitespace(lead),
    CRAWL_CONTENT_LIMITS.blueprintDescriptionChars,
  );
  return text ? { text, source: "content" } : null;
}

/** Splits long section text into sentences without dropping content. */
export function sectionSentences(text: string): string[] {
  const cleaned = cleanDecorativeDigitRuns(text).text;
  if (cleaned.length < CRAWL_CONTENT_LIMITS.blueprintSectionSentenceMinChars) {
    return cleaned ? [cleaned] : [];
  }
  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);
  return sentences.length > 1 ? sentences : [cleaned];
}
