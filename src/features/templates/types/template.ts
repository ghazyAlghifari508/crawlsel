/**
 * Vocabulary of the Templates library. A template is a curated, ready-to-use
 * artifact; it is neither an Inspiration reference nor a private extraction.
 */

export const TEMPLATE_TYPES = ["design_md", "html"] as const;
export type TemplateType = (typeof TEMPLATE_TYPES)[number];

export const TEMPLATE_CREATION_SOURCES = ["import", "extract"] as const;
export type TemplateCreationSource = (typeof TEMPLATE_CREATION_SOURCES)[number];

export const TEMPLATE_CREATION_INTENT_STATUSES = [
  "awaiting_extraction",
  "ready_to_ingest",
  "ingesting",
  "completed",
  "extraction_failed",
  "ingestion_failed",
] as const;
export type TemplateCreationIntentStatus = (typeof TEMPLATE_CREATION_INTENT_STATUSES)[number];

export const TEMPLATE_STATUSES = ["draft", "published", "unpublished"] as const;
export type TemplateStatus = (typeof TEMPLATE_STATUSES)[number];

export const TEMPLATE_CATEGORIES = [
  "saas",
  "portfolio",
  "ecommerce",
  "editorial",
  "agency",
] as const;
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

/** Only `permitted` can be published; the other values fail closed. */
export const TEMPLATE_REDISTRIBUTION = ["unverified", "permitted", "prohibited"] as const;
export type TemplateRedistribution = (typeof TEMPLATE_REDISTRIBUTION)[number];

export const TEMPLATE_ARTIFACT_KINDS = [
  "design_md",
  "design_data",
  "html_source",
  "html_preview",
  "html_package",
  "asset",
  "thumbnail",
  "favicon",
] as const;
export type TemplateArtifactKind = (typeof TEMPLATE_ARTIFACT_KINDS)[number];

/** `superseded` keeps the replaced version; only `active` rows are ever served. */
export const TEMPLATE_ARTIFACT_STATUSES = ["pending", "active", "superseded", "failed"] as const;

export const TEMPLATE_LIMITS = {
  slugChars: 80,
  nameChars: 120,
  shortDescriptionChars: 280,
  descriptionChars: 4_000,
  tags: 10,
  tagChars: 32,
  assetsPerTemplate: 100,
  assetPathChars: 200,
  activeBytesPerTemplate: 100_000_000,
  /** Larger sources are delivered as files, never truncated inline. */
  inlineSourceBytes: 1_500_000,
  relatedTemplates: 4,
} as const;

export const TEMPLATE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
