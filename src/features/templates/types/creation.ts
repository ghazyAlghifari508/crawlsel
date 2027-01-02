import { z } from "zod";
import {
  designSettingsSchema,
  htmlSettingsSchema,
  normalizeScrapeInput,
} from "~/features/scrape/types/request";
import type { ScrapeMode, ScrapeStatus } from "~/features/scrape/types/status";
import {
  TEMPLATE_CREATION_INTENT_STATUSES,
  TEMPLATE_CREATION_SOURCES,
  TEMPLATE_TYPES,
  type TemplateCreationIntentStatus,
  type TemplateCreationSource,
  type TemplateType,
} from "./template";

export const EXTRACTION_FILTER_TYPES = ["all", "design_md", "html"] as const;
export type ExtractionFilterType = (typeof EXTRACTION_FILTER_TYPES)[number];

export const CREATION_IDEMPOTENCY_MIN = 16;
export const CREATION_IDEMPOTENCY_MAX = 100;

export function templateTypeToScrapeMode(type: TemplateType): "design" | "html" {
  return type === "design_md" ? "design" : "html";
}

export function scrapeModeToTemplateType(mode: ScrapeMode): TemplateType | null {
  if (mode === "design") return "design_md";
  if (mode === "html") return "html";
  return null;
}

const idempotencyKeySchema = z
  .string()
  .trim()
  .min(CREATION_IDEMPOTENCY_MIN, "Idempotency key is too short.")
  .max(CREATION_IDEMPOTENCY_MAX, "Idempotency key is too long.");

export const eligibleExtractionListQuerySchema = z.strictObject({
  type: z.enum(EXTRACTION_FILTER_TYPES).default("all"),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).max(1_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(25).default(8),
});

export type EligibleExtractionListQuery = z.infer<typeof eligibleExtractionListQuerySchema>;

export const importFromExtractionSchema = z.strictObject({
  scrapeId: z.string().trim().min(1).max(64),
  rightsConfirmed: z.literal(true),
  idempotencyKey: idempotencyKeySchema,
});

export type ImportFromExtractionInput = z.infer<typeof importFromExtractionSchema>;

const validatedPublicUrl = z.string().transform((raw, ctx) => {
  try {
    return normalizeScrapeInput(raw);
  } catch {
    ctx.addIssue({
      code: "custom",
      message: "Enter a valid public http:// or https:// website URL.",
    });
    return z.NEVER;
  }
});

export const extractTemplateSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("design_md"),
    url: validatedPublicUrl,
    settings: designSettingsSchema.prefault({}),
    rightsConfirmed: z.literal(true),
    idempotencyKey: idempotencyKeySchema,
  }),
  z.strictObject({
    type: z.literal("html"),
    url: validatedPublicUrl,
    settings: htmlSettingsSchema.prefault({}),
    rightsConfirmed: z.literal(true),
    idempotencyKey: idempotencyKeySchema,
  }),
]);

export type ExtractTemplateInput = z.infer<typeof extractTemplateSchema>;

export interface ExtractionResourceStatus {
  kind: "source" | "screenshot" | "derived";
  label: string;
  available: boolean;
  required: boolean;
  byteLength: number | null;
  detail?: string;
}

export interface EligibleExtractionItem {
  id: string;
  type: TemplateType;
  websiteName: string;
  sourceUrl: string;
  domain: string;
  completedAt: string;
  eligible: boolean;
  ineligibleReason: string | null;
  screenshotUrl: string | null;
  hasCanonicalData: boolean;
  hasPreviewHtml: boolean;
  aiEnrichment: "applied" | "unavailable" | null;
}

export interface EligibleExtractionPage {
  items: EligibleExtractionItem[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  hasAny: boolean;
}

export interface EligibleExtractionPreview {
  id: string;
  type: TemplateType;
  websiteName: string;
  sourceUrl: string;
  domain: string;
  completedAt: string;
  eligible: boolean;
  ineligibleReason: string | null;
  screenshotUrl: string | null;
  resources: ExtractionResourceStatus[];
  aiEnrichment: "applied" | "unavailable" | null;
  aiEnrichmentDetail: string | null;
}

export interface TemplateExtractionCostInfo {
  type: TemplateType;
  mode: "design" | "html";
  credits: number;
  includesEnrichment: boolean;
  availableCredits: number;
  planName: string;
  activeJobs: number;
  concurrentJobsLimit: number;
}

export interface TemplateCreationMeta {
  design_md: TemplateExtractionCostInfo;
  html: TemplateExtractionCostInfo;
}

export interface TemplateCreationIntentSummary {
  id: string;
  source: TemplateCreationSource;
  templateType: TemplateType;
  sourceUrl: string;
  sourceHostname: string;
  scrapeId: string | null;
  templateId: string | null;
  status: TemplateCreationIntentStatus;
  scrapeStatus: ScrapeStatus | null;
  stageLabel: string;
  failureCode: string | null;
  failureMessage: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface TemplateCreationIntentDetail extends TemplateCreationIntentSummary {
  websiteName: string;
  screenshotUrl: string | null;
  templateName: string | null;
  templateSlug: string | null;
  scrapeMetadata: {
    activity?: string;
    failedAtStage?: ScrapeStatus;
    errorDetail?: string;
    errorMessage?: string;
    retryAfterSeconds?: number;
    retryAfterExpiresAt?: string;
    aiEnrichment?: "applied" | "unavailable";
    aiEnrichmentDetail?: string;
  } | null;
  retryAllowed: boolean;
  retryHint: string | null;
  retryCreditCost: number | null;
}

export const templateCreationIntentStatusSchema = z.enum(TEMPLATE_CREATION_INTENT_STATUSES);
export const templateCreationSourceSchema = z.enum(TEMPLATE_CREATION_SOURCES);
export const creationTemplateTypeSchema = z.enum(TEMPLATE_TYPES);
