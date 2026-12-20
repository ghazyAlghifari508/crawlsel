import { z } from "zod";
import type { CrawlPageContent } from "~/db/schema";
import { SCRAPE_LIMITS } from "./limits";

const CRAWL_PAGE_STATUSES = ["queued", "completed", "failed", "skipped"] as const;

export type CrawlPageStatus = (typeof CRAWL_PAGE_STATUSES)[number];

const url = z.string().max(SCRAPE_LIMITS.urlChars);

const crawlHeadingSchema = z.object({
  id: z.string().max(200).optional(),
  level: z.number().int().min(1).max(6),
  text: z.string().max(500),
});

const crawlSectionSchema = z.object({
  id: z.string().max(200).optional(),
  title: z.string().max(500).nullable(),
  level: z.number().int().min(1).max(6).nullable(),
  text: z.string().max(8_000),
});

export const crawlPageContentSchema = z.object({
  outgoingPages: z.array(url).max(200).optional(),
  description: z.string().max(2_000).nullable(),
  headings: z.array(z.string().max(500)).max(100),
  text: z.string().max(12_000),
  links: z.array(url).max(200),
  images: z.array(url).max(50),
  patterns: z.array(z.string().max(40)).max(10),
  headingLevels: z.array(crawlHeadingSchema).max(100).optional(),
  sections: z.array(crawlSectionSchema).max(50).optional(),
  internalLinks: z.array(url).max(100).optional(),
  externalLinks: z.array(url).max(100).optional(),
});

export const crawlPageSummarySchema = z.object({
  id: z.string().min(1).max(64),
  url,
  parentUrl: url.nullable(),
  depth: z.number().int().min(0).max(SCRAPE_LIMITS.maxDepth),
  status: z.enum(CRAWL_PAGE_STATUSES),
  title: z.string().max(300).nullable(),
  httpStatus: z.number().int().min(100).max(599).nullable(),
  error: z.string().max(300).nullable(),
  failureCode: z.string().max(100).nullable(),
  outgoingPages: z.array(url).max(200).default([]),
  updatedAt: z.string(),
});

export const crawlPageDetailSchema = crawlPageSummarySchema.extend({
  content: crawlPageContentSchema.nullable(),
});

export type CrawlPageSummary = z.infer<typeof crawlPageSummarySchema>;
export type CrawlPageDetail = z.infer<typeof crawlPageDetailSchema>;

export const crawlScopeInfoSchema = z.strictObject({
  maxPages: z.number().int().min(1).max(SCRAPE_LIMITS.maxPages),
  maxDepth: z.number().int().min(0).max(SCRAPE_LIMITS.maxDepth),
  followSubdomains: z.boolean(),
  urlRegex: z.string().max(SCRAPE_LIMITS.regexChars),
});

export const crawlScopeSchema = crawlScopeInfoSchema.nullable();

export type CrawlScopeInfo = z.infer<typeof crawlScopeInfoSchema>;

/** Minimal page shape shared by relation and graph helpers. */
export interface CrawlRelationPage {
  url: string;
  parentUrl: string | null;
  depth: number;
  status: CrawlPageStatus;
  title: string | null;
  outgoingPages?: string[];
  content?: Pick<CrawlPageContent, "outgoingPages" | "links"> | null;
}

export interface CrawlGraphInput extends CrawlRelationPage {
  id: string;
  httpStatus: number | null;
}

/** Full persisted page shape consumed by blueprint generation. */
export interface CrawlStoredPage extends CrawlRelationPage {
  id: string;
  httpStatus: number | null;
  content: CrawlPageContent | null;
  error: string | null;
  failureCode?: string | null;
}

export interface CrawlBlueprintScope {
  maxPages: number;
  maxDepth: number;
  followSubdomains?: boolean;
  urlRegex?: string;
}

export function crawlOutgoingPages(page: CrawlRelationPage): string[] {
  return page.outgoingPages ?? page.content?.outgoingPages ?? page.content?.links ?? [];
}

export function parseCrawlPageResponse(raw: unknown): CrawlPageDetail | null {
  const parsed = z.object({ page: crawlPageDetailSchema }).safeParse(raw);
  return parsed.success ? parsed.data.page : null;
}

export function parseCrawlPagesResponse(raw: unknown): CrawlPageDetail[] | null {
  const parsed = z.object({ pages: z.array(crawlPageDetailSchema) }).safeParse(raw);
  return parsed.success ? parsed.data.pages : null;
}
