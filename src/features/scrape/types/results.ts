import { z } from "zod";

const ARTIFACT_KINDS = ["html", "preview_html", "screenshot", "image"] as const;

export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];

/** How the HTML preview was built and what could not be reconstructed. */
export interface PreviewReport {
  /** `source-fallback` sanitizes the source document because no snapshot exists. */
  source: "snapshot" | "source-fallback";
  stylesheets?: number;
  missingStylesheets?: number;
  embeddedResources?: number;
  /** Never loaded during capture (blocked, failed or not requested). */
  missingResources?: number;
  /** Loaded but over a preview budget. */
  omittedResources?: number;
}

export const artifactKindSchema = z.enum(ARTIFACT_KINDS);

export const artifactReferenceSchema = z.strictObject({
  id: z.string().min(1).max(64),
  kind: artifactKindSchema,
  contentType: z.string().min(1).max(100),
  byteLength: z.number().int().positive(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  createdAt: z.iso.datetime(),
});

const designDocumentReferenceSchema = z.strictObject({
  id: z.string().min(1).max(64),
  version: z.number().int().positive(),
  modelVersion: z.number().int().positive().nullable(),
  createdAt: z.iso.datetime(),
});

const resultBase = {
  jobId: z.string().min(1).max(64),
  completedAt: z.iso.datetime(),
};

const htmlResultSchema = z.strictObject({
  ...resultBase,
  mode: z.literal("html"),
  finalUrl: z.string().max(4096),
  title: z.string().max(300).nullable(),
  httpStatus: z.number().int().min(100).max(599).optional(),
  artifacts: z.strictObject({
    html: artifactReferenceSchema,
    previewHtml: artifactReferenceSchema.optional(),
    screenshot: artifactReferenceSchema.optional(),
  }),
});

const designResultSchema = z.strictObject({
  ...resultBase,
  mode: z.literal("design"),
  finalUrl: z.string().max(4096),
  title: z.string().max(300).nullable(),
  document: designDocumentReferenceSchema,
  artifacts: z.strictObject({
    previewHtml: artifactReferenceSchema.optional(),
    screenshot: artifactReferenceSchema.optional(),
  }),
});

const crawlResultSchema = z.strictObject({
  ...resultBase,
  mode: z.literal("crawl"),
  counts: z.strictObject({
    discovered: z.number().int().min(0),
    completed: z.number().int().min(0),
    skipped: z.number().int().min(0),
    failed: z.number().int().min(0),
  }),
});

const imagesResultSchema = z.strictObject({
  ...resultBase,
  mode: z.literal("images"),
  outcome: z.enum(["complete", "partial", "empty", "all-failed"]),
  counts: z.strictObject({
    discovered: z.number().int().min(0),
    processed: z.number().int().min(0),
    saved: z.number().int().min(0),
    failed: z.number().int().min(0),
  }),
});

export const extractionResultReferenceSchema = z.discriminatedUnion("mode", [
  htmlResultSchema,
  designResultSchema,
  crawlResultSchema,
  imagesResultSchema,
]);
