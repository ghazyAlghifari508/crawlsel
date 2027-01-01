import { z } from "zod";
import { designOverviewSchema, proseText, shortLabel, tokenValue } from "./design-data-tokens";

/**
 * Internal source associations, parsing diagnostics, conflict records, and
 * administrative review overrides. These fields stay inside private storage
 * and admin services; they are stripped before public template presentation.
 */

const sourceAssociationSchema = z.strictObject({
  entityKind: z.enum([
    "overview",
    "color",
    "font",
    "type_scale",
    "spacing",
    "radius",
    "border",
    "surface",
    "elevation",
    "layout",
    "component",
    "motion",
    "responsive",
    "art_direction",
    "guideline",
    "token",
  ]),
  entityId: shortLabel,
  heading: z.string().max(240).optional(),
  section: z.string().max(120).optional(),
  line: z.number().int().positive().optional(),
  column: z.number().int().positive().optional(),
  tableRow: z.number().int().nonnegative().optional(),
  codeBlockIndex: z.number().int().nonnegative().optional(),
  originalName: z.string().max(200).optional(),
  originalValue: z.string().max(1_000).optional(),
});

const parsingConflictCandidateSchema = z.strictObject({
  value: tokenValue,
  heading: z.string().max(240).optional(),
  line: z.number().int().positive().optional(),
  context: shortLabel.optional(),
});

const parsingConflictSchema = z.strictObject({
  id: shortLabel,
  kind: z.enum([
    "color",
    "typography",
    "spacing",
    "radius",
    "border",
    "shadow",
    "css_token",
    "json_token",
    "component_property",
    "reference",
  ]),
  key: shortLabel,
  reason: z.enum(["conflicting_values", "conflicting_reference", "ambiguous_semantic_role"]),
  candidates: z.array(parsingConflictCandidateSchema).min(2).max(20),
  resolutionStatus: z.enum(["unresolved", "admin_resolved"]).default("unresolved"),
});

const referenceIssueSchema = z.strictObject({
  tokenName: shortLabel,
  reference: tokenValue,
  kind: z.enum(["missing", "circular", "conflict", "invalid", "max_depth"]),
  chain: z.array(shortLabel).max(32).optional(),
});

export const designSourceMetadataSchema = z.strictObject({
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  byteLength: z.number().int().positive(),
  encoding: z.literal("utf-8"),
  lineCount: z.number().int().nonnegative(),
  sectionCount: z.number().int().nonnegative(),
  hadFrontmatter: z.boolean().optional(),
  hadHtmlNodes: z.boolean().optional(),
});

const parsingCoverageSchema = z.strictObject({
  recognizedCategories: z.array(shortLabel).max(32),
  unclassifiedSections: z.array(z.string().max(240)).max(100),
});

export const designParsingStateSchema = z.strictObject({
  parserVersion: shortLabel,
  validatedAt: z.iso.datetime(),
  validationState: z.enum(["valid", "partial", "failed"]),
  coverage: parsingCoverageSchema,
  warnings: z.array(proseText).max(200),
  conflicts: z.array(parsingConflictSchema).max(200),
  unresolvedReferences: z.array(referenceIssueSchema).max(200),
  circularReferences: z.array(referenceIssueSchema).max(100),
  sourceAssociations: z.array(sourceAssociationSchema).max(1_000),
});

/**
 * Administrator overrides applied on top of parsed design data without
 * mutating the original Markdown or original extracted entries.
 */
export const designReviewOverridesSchema = z.strictObject({
  overview: designOverviewSchema.optional(),
  colorOverrides: z
    .array(
      z.strictObject({
        targetId: shortLabel,
        displayName: shortLabel.optional(),
        role: shortLabel.optional(),
        group: shortLabel.optional(),
        usage: proseText.optional(),
        resolvedValue: tokenValue.optional(),
        status: z.enum(["active", "needs_review"]).default("active"),
      }),
    )
    .max(200)
    .optional(),
  typographyOverrides: z
    .array(
      z.strictObject({
        targetId: shortLabel,
        name: shortLabel.optional(),
        role: shortLabel.optional(),
        usage: proseText.optional(),
        status: z.enum(["active", "needs_review"]).default("active"),
      }),
    )
    .max(60)
    .optional(),
  componentOverrides: z
    .array(
      z.strictObject({
        targetId: shortLabel,
        name: shortLabel.optional(),
        description: proseText.optional(),
        status: z.enum(["active", "needs_review"]).default("active"),
      }),
    )
    .max(100)
    .optional(),
  spacingOverrides: z
    .array(
      z.strictObject({
        targetId: shortLabel,
        name: shortLabel.optional(),
        usage: proseText.optional(),
        resolvedValue: tokenValue.optional(),
        status: z.enum(["active", "needs_review"]).default("active"),
      }),
    )
    .max(100)
    .optional(),
  shapeOverrides: z
    .array(
      z.strictObject({
        targetId: shortLabel,
        name: shortLabel.optional(),
        usage: proseText.optional(),
        resolvedValue: tokenValue.optional(),
        status: z.enum(["active", "needs_review"]).default("active"),
      }),
    )
    .max(100)
    .optional(),
  surfaceOverrides: z
    .array(
      z.strictObject({
        targetId: shortLabel,
        name: shortLabel.optional(),
        usage: proseText.optional(),
        status: z.enum(["active", "needs_review"]).default("active"),
      }),
    )
    .max(80)
    .optional(),
  elevationOverrides: z
    .array(
      z.strictObject({
        targetId: shortLabel,
        name: shortLabel.optional(),
        usage: proseText.optional(),
        resolvedValue: tokenValue.optional(),
        status: z.enum(["active", "needs_review"]).default("active"),
      }),
    )
    .max(60)
    .optional(),
  conflictResolutions: z
    .array(
      z.strictObject({
        conflictId: shortLabel,
        selectedValue: tokenValue.optional(),
        note: proseText.optional(),
      }),
    )
    .max(200)
    .optional(),
  resolvedConflictIds: z.array(shortLabel).max(200).optional(),
  hiddenSectionKeys: z.array(shortLabel).max(20).optional(),
});

export const designAdminReviewSchema = z.strictObject({
  reviewedAt: z.iso.datetime().optional(),
  reviewedBy: shortLabel.optional(),
  notes: proseText.optional(),
  baseSourceSha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
  baseParserVersion: shortLabel.optional(),
  preservedAcrossReprocess: z.boolean().default(true),
  overrides: designReviewOverridesSchema.optional(),
});

export type SourceAssociation = z.infer<typeof sourceAssociationSchema>;
export type ParsingConflict = z.infer<typeof parsingConflictSchema>;
export type ReferenceIssue = z.infer<typeof referenceIssueSchema>;
export type DesignReviewOverrides = z.infer<typeof designReviewOverridesSchema>;
export type DesignAdminReview = z.infer<typeof designAdminReviewSchema>;

export interface AdminDesignReviewSummary {
  templateId: string;
  slug: string;
  sourceSha256: string | null;
  derivedSourceSha256: string | null;
  isStale: boolean;
  parserVersion: string | null;
  currentParserVersion: string;
  parserOutdated: boolean;
  validationState: "valid" | "partial" | "failed" | "missing";
  recognizedCategories: string[];
  unclassifiedSections: string[];
  warnings: string[];
  conflicts: ParsingConflict[];
  unresolvedReferences: ReferenceIssue[];
  circularReferences: ReferenceIssue[];
  sourceAssociations: SourceAssociation[];
  counts: {
    colors: number;
    fonts: number;
    typeScale: number;
    spacing: number;
    radii: number;
    borders: number;
    surfaces: number;
    elevation: number;
    components: number;
    guidelines: number;
    tokens: number;
  };
  review: DesignAdminReview | null;
  canPublishDesignData: boolean;
}
