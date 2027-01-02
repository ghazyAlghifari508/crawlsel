import { z } from "zod";
import type { TemplateArtifactRow, TemplateRow } from "~/db/schema";
import { TemplateError } from "~/features/templates/services/errors";
import { searchParamsRecord } from "~/features/templates/types/catalog";
import { designReviewOverridesSchema } from "~/features/templates/types/design-review";
import {
  TEMPLATE_ARTIFACT_KINDS,
  TEMPLATE_CATEGORIES,
  TEMPLATE_LIMITS,
  TEMPLATE_REDISTRIBUTION,
  TEMPLATE_SLUG_PATTERN,
  TEMPLATE_STATUSES,
  TEMPLATE_TYPES,
} from "~/features/templates/types/template";
import { safeHttpUrl } from "~/lib/safe-url";

/**
 * Administrative input contracts. Status, timestamps and actor references are
 * never accepted from a request; the schemas are strict so sending one fails.
 */

const text = (maximum: number) => z.string().trim().min(1).max(maximum);
const clearableText = (maximum: number) => text(maximum).nullable().optional();

function isPublicLink(raw: string): boolean {
  if (!safeHttpUrl(raw)) return false;
  const { username, password } = new URL(raw);
  return !username && !password;
}

const link = z
  .string()
  .trim()
  .max(2_000)
  .refine(isPublicLink, "Only http(s) links without credentials are allowed.")
  .nullable()
  .optional();

const editableFields = {
  shortDescription: clearableText(TEMPLATE_LIMITS.shortDescriptionChars),
  description: clearableText(TEMPLATE_LIMITS.descriptionChars),
  category: z.enum(TEMPLATE_CATEGORIES).nullable().optional(),
  tags: z
    .array(z.string().trim().toLowerCase().min(1).max(TEMPLATE_LIMITS.tagChars))
    .max(TEMPLATE_LIMITS.tags)
    .transform((tags) => [...new Set(tags)])
    .optional(),
  originalUrl: link,
  authorName: clearableText(120),
  authorUrl: link,
  /** SPDX identifier or expression, or a `LicenseRef-` name. */
  licenseId: z
    .string()
    .trim()
    .max(100)
    .regex(/^[A-Za-z0-9][A-Za-z0-9.+\-() ]*$/)
    .nullable()
    .optional(),
  licenseNotes: clearableText(4_000),
  redistribution: z.enum(TEMPLATE_REDISTRIBUTION).optional(),
  redistributionNote: clearableText(2_000),
  thumbnailAlt: clearableText(200),
};

const slug = z.string().max(TEMPLATE_LIMITS.slugChars).regex(TEMPLATE_SLUG_PATTERN);
const name = text(TEMPLATE_LIMITS.nameChars);

export const templateDraftSchema = z.strictObject({
  type: z.enum(TEMPLATE_TYPES),
  slug,
  name,
  /** An extraction this administrator owns, recorded as provenance only. */
  sourceScrapeId: z.string().min(1).max(64).optional(),
  ...editableFields,
});

export const templateUpdateSchema = z.strictObject({
  slug: slug.optional(),
  name: name.optional(),
  expectedUpdatedAt: z.iso.datetime().optional(),
  ...editableFields,
});

export const templateStatusSchema = z.strictObject({
  action: z.enum(["publish", "unpublish", "delete"]),
  reason: text(500).optional(),
  expectedUpdatedAt: z.iso.datetime().optional(),
});

export const artifactRemoveSchema = z.strictObject({
  kind: z.enum(TEMPLATE_ARTIFACT_KINDS),
  path: z.string().max(TEMPLATE_LIMITS.assetPathChars).optional(),
  expectedUpdatedAt: z.iso.datetime().optional(),
});

export const htmlEntrySelectSchema = z.strictObject({
  entryPath: z.string().trim().min(1).max(TEMPLATE_LIMITS.assetPathChars),
  expectedUpdatedAt: z.iso.datetime().optional(),
});

export const designReviewActionSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("reprocess"),
    force: z.boolean().optional(),
  }),
  z.strictObject({
    action: z.literal("save"),
    overrides: designReviewOverridesSchema,
    notes: z.string().trim().min(1).max(4_000).optional(),
    preservedAcrossReprocess: z.boolean().default(true),
  }),
]);

/** Stored file metadata for administrators; storage keys stay server-side. */
export type AdminTemplateArtifact = Pick<
  TemplateArtifactRow,
  | "id"
  | "kind"
  | "path"
  | "contentType"
  | "byteLength"
  | "sha256"
  | "version"
  | "width"
  | "height"
  | "createdAt"
>;

export type AdminTemplate = TemplateRow & { artifacts: AdminTemplateArtifact[] };

export interface AdminTemplatePage {
  items: AdminTemplate[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  hasAny: boolean;
}

export type TemplateDraftInput = z.infer<typeof templateDraftSchema>;
export type TemplateUpdateInput = z.infer<typeof templateUpdateSchema>;
export type TemplateStatusInput = z.infer<typeof templateStatusSchema>;

export const adminListQuerySchema = z.strictObject({
  type: z.enum(TEMPLATE_TYPES).optional(),
  status: z.enum(TEMPLATE_STATUSES).optional(),
  category: z.enum(TEMPLATE_CATEGORIES).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).max(1_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

export type TemplateAdminListQuery = z.infer<typeof adminListQuerySchema>;

export function parseAdminListQuery(params: URLSearchParams): TemplateAdminListQuery {
  const parsed = adminListQuerySchema.safeParse(searchParamsRecord(params));
  if (!parsed.success) {
    throw new TemplateError("INVALID_REQUEST", "The template list query is not valid.");
  }
  return parsed.data;
}
