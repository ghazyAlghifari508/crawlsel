import type { CrawlHeading, CrawlPageContent, CrawlSection } from "~/db/schema";
import { decodeHtmlEntities, extractPageTitle } from "~/features/scrape/services/html/document";
import { CRAWL_CONTENT_LIMITS } from "~/features/scrape/types/limits";
import type { ScrapeRequest } from "~/features/scrape/types/request";
import { isCrawlScope } from "./scope";

type CrawlSettings = Extract<ScrapeRequest, { mode: "crawl" }>["settings"];

export interface ExtractedCrawlPage {
  title: string | null;
  content: CrawlPageContent;
}

function textOf(html: string): string {
  const stripped = html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<[^>]+>/g, " ");
  return decodeHtmlEntities(stripped).replace(/\s+/g, " ").trim();
}

function extractHeadings(body: string): CrawlHeading[] {
  const headings: CrawlHeading[] = [];
  for (const match of body.matchAll(/<h([1-6])\b([^>]*)>([\s\S]*?)<\/h[1-6]\s*>/gi)) {
    if (headings.length >= CRAWL_CONTENT_LIMITS.headings) break;
    const level = Number.parseInt(match[1] ?? "", 10);
    const idAttr = (match[2] ?? "").match(/\bid\s*=\s*["']([^"']+)["']/i)?.[1]?.trim();
    const id = idAttr ? idAttr.slice(0, 200) : undefined;
    const text = textOf(match[3] ?? "").slice(0, CRAWL_CONTENT_LIMITS.headingChars);
    if (!text) continue;
    headings.push(id ? { id, level, text } : { level, text });
  }
  return headings;
}

function extractSections(body: string): CrawlSection[] {
  const boundaries: Array<{ index: number; level: number; title: string; id?: string }> = [];
  for (const match of body.matchAll(/<h([1-6])\b([^>]*)>([\s\S]*?)<\/h[1-6]\s*>/gi)) {
    if (boundaries.length >= CRAWL_CONTENT_LIMITS.headings) break;
    const title = textOf(match[3] ?? "")
      .slice(0, CRAWL_CONTENT_LIMITS.headingChars)
      .trim();
    if (!title) continue;
    const level = Number.parseInt(match[1] ?? "", 10);
    const idAttr = (match[2] ?? "").match(/\bid\s*=\s*["']([^"']+)["']/i)?.[1]?.trim();
    boundaries.push({
      index: match.index ?? 0,
      level,
      title,
      ...(idAttr ? { id: idAttr.slice(0, 200) } : {}),
    });
  }
  if (boundaries.length === 0) {
    const text = textOf(body).slice(
      0,
      Math.min(CRAWL_CONTENT_LIMITS.sectionTextChars, CRAWL_CONTENT_LIMITS.totalSectionChars),
    );
    return text ? [{ title: null, level: null, text }] : [];
  }
  const sections: CrawlSection[] = [];
  let totalChars = 0;
  for (let index = 0; index < boundaries.length; index += 1) {
    if (
      sections.length >= CRAWL_CONTENT_LIMITS.sections ||
      totalChars >= CRAWL_CONTENT_LIMITS.totalSectionChars
    ) {
      break;
    }
    const current = boundaries[index];
    if (!current) continue;
    const next = boundaries[index + 1];
    const slice = body.slice(current.index, next ? next.index : body.length);
    const withoutHeading = slice.replace(/<h[1-6]\b[^>]*>[\s\S]*?<\/h[1-6]\s*>/i, " ");
    const remaining = CRAWL_CONTENT_LIMITS.totalSectionChars - totalChars;
    const text = textOf(withoutHeading).slice(
      0,
      Math.min(CRAWL_CONTENT_LIMITS.sectionTextChars, remaining),
    );
    if (!text) continue;
    totalChars += text.length;
    sections.push({
      ...(current.id ? { id: current.id } : {}),
      title: current.title,
      level: current.level,
      text,
    });
  }
  return sections;
}

function extractDescription(html: string): string | null {
  for (const meta of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = new Map<string, string>();
    for (const attr of meta[0].matchAll(/([a-zA-Z][\w:-]*)\s*=\s*["']([^"']*)["']/g)) {
      attributes.set((attr[1] ?? "").toLowerCase(), attr[2] ?? "");
    }
    const name = (attributes.get("name") ?? attributes.get("property") ?? "").toLowerCase();
    if (name !== "description" && name !== "og:description") continue;
    const decoded = decodeHtmlEntities(attributes.get("content") ?? "")
      .replace(/\s+/g, " ")
      .trim();
    if (decoded) return decoded.slice(0, CRAWL_CONTENT_LIMITS.descriptionChars);
  }
  return null;
}

function extractMainBody(html: string, mainContentOnly: boolean): string {
  if (!mainContentOnly) {
    return html.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i)?.[1] ?? html;
  }
  const main =
    html.match(/<main\b[^>]*>([\s\S]*?)<\/main\s*>/i)?.[1] ??
    html.match(/<article\b[^>]*>([\s\S]*?)<\/article\s*>/i)?.[1] ??
    html.match(/<div\b[^>]*\brole=["']main["'][^>]*>([\s\S]*?)<\/div\s*>/i)?.[1] ??
    html;
  return main.replace(/<(nav|footer|aside)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ");
}

function normalizeResourceUrl(raw: string, base: string): string | null {
  const decoded = decodeHtmlEntities(raw).trim();
  if (!decoded || decoded.length > CRAWL_CONTENT_LIMITS.urlChars) return null;
  try {
    const url = new URL(decoded, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    url.hash = "";
    return url.href.length <= CRAWL_CONTENT_LIMITS.urlChars ? url.href : null;
  } catch {
    return null;
  }
}

function tagAttributeUrls(
  html: string,
  tagPattern: RegExp,
  attribute: string,
  base: string,
  limit: number,
): string[] {
  const attributePattern = new RegExp(`\\b${attribute}\\s*=\\s*["']([^"']+)["']`, "i");
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const tag of html.matchAll(tagPattern)) {
    const attr = attributePattern.exec(tag[0]);
    if (!attr?.[1]) continue;
    const resolved = normalizeResourceUrl(attr[1], base);
    if (!resolved || seen.has(resolved)) continue;
    seen.add(resolved);
    urls.push(resolved);
    if (urls.length >= limit) break;
  }
  return urls;
}

const OBSERVED_PATTERNS = ["nav", "header", "footer", "form", "table"] as const;

/** Extracts bounded structured content from one retrieved HTML document. */
export function extractStructuredPage(input: {
  html: string;
  finalUrl: string;
  seed: string;
  settings: CrawlSettings;
}): ExtractedCrawlPage {
  const { html, finalUrl, seed, settings } = input;
  const anchorLinks = tagAttributeUrls(
    html,
    /<a\b[^>]*>/gi,
    "href",
    finalUrl,
    CRAWL_CONTENT_LIMITS.links,
  );
  const body = extractMainBody(html, settings.mainContentOnly);
  const headingLevels = extractHeadings(body);
  const inScope = anchorLinks.filter((url) => isCrawlScope(url, seed, settings.followSubdomains));
  const outgoingPages = inScope.slice(0, CRAWL_CONTENT_LIMITS.internalLinks);
  const externalLinks = anchorLinks
    .filter((url) => !isCrawlScope(url, seed, settings.followSubdomains))
    .slice(0, CRAWL_CONTENT_LIMITS.externalLinks);
  const patterns = OBSERVED_PATTERNS.filter((tag) => new RegExp(`<${tag}\\b`, "i").test(html));
  const content: CrawlPageContent = {
    outgoingPages,
    description: extractDescription(html),
    headings: headingLevels.map((heading) => heading.text),
    text: textOf(body).slice(0, CRAWL_CONTENT_LIMITS.textChars),
    links: settings.includeLinks ? anchorLinks : [],
    images: settings.includeImages
      ? tagAttributeUrls(html, /<img\b[^>]*>/gi, "src", finalUrl, CRAWL_CONTENT_LIMITS.images)
      : [],
    patterns,
    headingLevels,
    sections: extractSections(body),
    internalLinks: settings.includeLinks ? outgoingPages : [],
    externalLinks: settings.includeLinks ? externalLinks : [],
  };
  return { title: extractPageTitle(html), content };
}
