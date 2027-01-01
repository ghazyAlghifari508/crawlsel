import { z } from "zod";
import type { ScrapeMetadata } from "~/db/schema";
import { crawlPageSummarySchema, crawlScopeSchema } from "~/features/scrape/types/crawl";
import { artifactKindSchema } from "~/features/scrape/types/results";
import {
  isTerminalScrapeStatus,
  SCRAPE_MODES,
  SCRAPE_STATUSES,
} from "~/features/scrape/types/status";
import { designLanguageSchema } from "./design-language";

export const SCRAPE_POLL_INTERVAL_MS = 1500;

export function shouldContinuePolling(status: string): boolean {
  return !isTerminalScrapeStatus(status);
}

const artifactSchema = z.object({
  id: z.string(),
  kind: artifactKindSchema,
  contentType: z.string(),
  byteLength: z.number().int().positive(),
  sha256: z.string(),
  createdAt: z.string(),
});

const imageEvidenceSchema = z.object({
  sources: z.array(z.string().max(40)).max(20),
  alt: z.string().max(500).nullable(),
  classificationReason: z.string().max(200).optional(),
  dimensionError: z.string().max(200).optional(),
});

/** Owner-scoped image row plus its verified metadata and status. */
export const scrapeImageDetailSchema = z.object({
  id: z.string(),
  url: z.string().max(4096),
  pageUrl: z.string().max(4096),
  artifactId: z.string().max(64).nullable(),
  failureCode: z.string().max(100).nullable(),
  httpStatus: z.number().int().min(100).max(599).nullable(),
  format: z.string().max(20).nullable(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  classification: z.enum(["logo", "icon", "illustration", "photograph", "screenshot"]).nullable(),
  evidence: imageEvidenceSchema,
  status: z.enum(["queued", "completed", "failed"]),
  error: z.string().max(300).nullable(),
});

export type ScrapeImageDetail = z.infer<typeof scrapeImageDetailSchema>;

/**
 * Wire shape of one owner-scoped detail response. Validated at the network
 * boundary so the UI never trusts a field the server did not promise.
 */
const scrapeStatusSnapshotSchema = z.object({
  id: z.string(),
  sourceUrl: z.string(),
  domain: z.string(),
  title: z.string().nullable(),
  mode: z.enum(SCRAPE_MODES),
  status: z.enum(SCRAPE_STATUSES),
  metadata: z.custom<ScrapeMetadata>((value) => typeof value === "object" && value !== null),
  createdAt: z.string(),
  updatedAt: z.string(),
  artifacts: z.array(artifactSchema).default([]),
  images: z.array(scrapeImageDetailSchema).default([]),
  pages: z.array(crawlPageSummarySchema).default([]),
  crawlScope: crawlScopeSchema.default(null),
  document: z
    .object({
      id: z.string(),
      version: z.number().int().positive(),
      modelVersion: z.number().int().nullable(),
      designMd: z.string().min(1),
      designLanguage: designLanguageSchema.nullable().optional(),
      createdAt: z.string(),
    })
    .nullable()
    .default(null),
});

export type ScrapeStatusSnapshot = z.infer<typeof scrapeStatusSnapshotSchema>;

export function parseScrapeStatusResponse(raw: unknown): ScrapeStatusSnapshot | null {
  const parsed = z.object({ scrape: scrapeStatusSnapshotSchema }).safeParse(raw);
  return parsed.success ? parsed.data.scrape : null;
}
