import { z } from "zod";

/**
 * Shared Zod primitives for structured design data v2 (`design_data` artifact).
 * Every category is optional: absent document facts stay omitted, never invented.
 */

export const shortLabel = z.string().trim().min(1).max(120);
export const tokenValue = z.string().trim().min(1).max(1_000);
export const proseText = z.string().trim().min(1).max(4_000);
export const codeSnippet = z.string().max(32_000);
export const propMap = z.record(shortLabel, tokenValue);

export const designOverviewSchema = z.strictObject({
  name: shortLabel.optional(),
  summary: proseText.optional(),
  visualIdentity: proseText.optional(),
  philosophy: proseText.optional(),
  appearance: z.enum(["light", "dark", "mixed"]).optional(),
  personality: z.array(shortLabel).max(20).optional(),
  principles: z.array(proseText).max(20).optional(),
  sourceReference: shortLabel.optional(),
});

export const semanticColorEntrySchema = z.strictObject({
  id: shortLabel,
  tokenName: shortLabel.optional(),
  name: shortLabel,
  authoredValue: tokenValue,
  normalizedValue: tokenValue.optional(),
  resolvedValue: tokenValue.optional(),
  colorSpace: shortLabel.optional(),
  alpha: z.number().min(0).max(1).optional(),
  hasAlpha: z.boolean().optional(),
  inSrgbGamut: z.boolean().optional(),
  previewLimited: z.boolean().optional(),
  role: shortLabel.optional(),
  group: shortLabel.optional(),
  usage: proseText.optional(),
  reference: tokenValue.optional(),
  hasConflict: z.boolean().optional(),
});

export const colorGroupSchema = z.strictObject({
  key: shortLabel,
  label: shortLabel,
  colorIds: z.array(shortLabel).max(200),
});

export const fontFamilyEntrySchema = z.strictObject({
  id: shortLabel,
  family: shortLabel,
  authoredStack: tokenValue.optional(),
  category: shortLabel.optional(),
  weights: z.array(shortLabel).max(20).optional(),
  fallbacks: z.array(shortLabel).max(20).optional(),
  usage: proseText.optional(),
  sourceReference: shortLabel.optional(),
});

export const typeScaleEntrySchema = z.strictObject({
  id: shortLabel,
  name: shortLabel,
  role: shortLabel.optional(),
  fontFamily: shortLabel.optional(),
  fontFamilyRef: shortLabel.optional(),
  fontSize: tokenValue.optional(),
  fontWeight: shortLabel.optional(),
  lineHeight: tokenValue.optional(),
  letterSpacing: tokenValue.optional(),
  fontStyle: shortLabel.optional(),
  textTransform: shortLabel.optional(),
  fontFeatureSettings: tokenValue.optional(),
  usage: proseText.optional(),
});

export const spacingEntrySchema = z.strictObject({
  id: shortLabel,
  name: shortLabel,
  property: shortLabel.optional(),
  authoredValue: tokenValue,
  resolvedValue: tokenValue.optional(),
  role: shortLabel.optional(),
  usage: proseText.optional(),
  reference: tokenValue.optional(),
  componentScope: shortLabel.optional(),
  hasConflict: z.boolean().optional(),
});

export const radiusEntrySchema = z.strictObject({
  id: shortLabel,
  name: shortLabel,
  authoredValue: tokenValue,
  resolvedValue: tokenValue.optional(),
  shape: z.enum(["pill", "circle", "ellipse", "rounded", "square", "exact"]).optional(),
  role: shortLabel.optional(),
  usage: proseText.optional(),
  reference: tokenValue.optional(),
  componentScope: shortLabel.optional(),
  hasConflict: z.boolean().optional(),
});

export const borderEntrySchema = z.strictObject({
  id: shortLabel,
  name: shortLabel,
  width: tokenValue.optional(),
  style: shortLabel.optional(),
  color: tokenValue.optional(),
  authoredValue: tokenValue.optional(),
  role: shortLabel.optional(),
  usage: proseText.optional(),
  componentScope: shortLabel.optional(),
  hasConflict: z.boolean().optional(),
});

export const surfaceEntrySchema = z.strictObject({
  id: shortLabel,
  name: shortLabel,
  role: z.enum(["canvas", "surface", "nested", "elevated", "overlay", "boundary"]).optional(),
  authoredValue: tokenValue,
  normalizedValue: tokenValue.optional(),
  usage: proseText.optional(),
  hasConflict: z.boolean().optional(),
});

export const elevationEntrySchema = z.strictObject({
  id: shortLabel,
  name: shortLabel,
  authoredValue: tokenValue,
  resolvedValue: tokenValue.optional(),
  role: shortLabel.optional(),
  usage: proseText.optional(),
  reference: tokenValue.optional(),
  hasConflict: z.boolean().optional(),
});

export const layoutItemSchema = z.strictObject({
  name: shortLabel,
  kind: z.enum(["container", "grid", "alignment", "rhythm", "navigation", "rule"]),
  value: tokenValue.optional(),
  scope: z.enum(["reusable", "example"]),
  properties: propMap.optional(),
  description: proseText.optional(),
});

export const componentAnatomyPartSchema = z.strictObject({
  id: shortLabel,
  role: z.enum([
    "container",
    "label",
    "leading-content",
    "trailing-content",
    "icon",
    "media",
    "supporting-text",
    "nested-surface",
    "separator",
    "heading",
    "control",
  ]),
  name: shortLabel.optional(),
  parent: shortLabel.optional(),
  description: proseText.optional(),
  properties: propMap.optional(),
});

export const componentVariantSchema = z.strictObject({
  name: shortLabel,
  kind: z.enum(["base", "variant", "size", "state", "context"]),
  description: proseText.optional(),
  properties: propMap.optional(),
  overrides: propMap.optional(),
});

export const codeExampleSchema = z.strictObject({
  language: z.string().trim().max(40),
  code: codeSnippet,
  label: shortLabel.optional(),
});

export const componentSpecSchema = z.strictObject({
  id: shortLabel,
  name: shortLabel,
  family: shortLabel.optional(),
  description: proseText.optional(),
  visualRole: shortLabel.optional(),
  anatomy: z.array(componentAnatomyPartSchema).max(40).optional(),
  containerProperties: propMap.optional(),
  internalLayout: propMap.optional(),
  dimensions: propMap.optional(),
  typography: propMap.optional(),
  colors: propMap.optional(),
  spacing: propMap.optional(),
  borders: propMap.optional(),
  radius: propMap.optional(),
  shadows: propMap.optional(),
  iconTreatment: propMap.optional(),
  mediaTreatment: propMap.optional(),
  variants: z.array(componentVariantSchema).max(30).optional(),
  states: z
    .array(
      z.strictObject({
        state: shortLabel,
        properties: propMap.optional(),
        description: proseText.optional(),
      }),
    )
    .max(20)
    .optional(),
  usageGuidance: z.array(proseText).max(30).optional(),
  examples: z.array(codeExampleSchema).max(12).optional(),
});

export const motionEntrySchema = z.strictObject({
  id: shortLabel,
  name: shortLabel,
  kind: z.enum(["duration", "easing", "property", "animation", "transition"]),
  property: shortLabel.optional(),
  authoredValue: tokenValue,
  resolvedValue: tokenValue.optional(),
  usage: proseText.optional(),
  isRecommendation: z.boolean(),
});

export const responsiveBreakpointSchema = z.strictObject({
  name: shortLabel,
  authoredValue: tokenValue,
  usage: proseText.optional(),
});

export const responsiveGuidanceSchema = z.strictObject({
  category: z.enum([
    "container",
    "grid",
    "navigation",
    "typography",
    "spacing",
    "component",
    "general",
  ]),
  text: proseText,
  isRecommendation: z.boolean(),
});

export const artDirectionEntrySchema = z.strictObject({
  aspect: shortLabel,
  description: proseText,
});

export const designGuidelineSchema = z.strictObject({
  kind: z.enum(["do", "dont", "note", "principle", "accessibility", "constraint"]),
  text: proseText,
  context: shortLabel.optional(),
});

export const implementationGuidanceSchema = z.strictObject({
  title: shortLabel.optional(),
  category: z.enum([
    "agent",
    "design-to-code",
    "component",
    "css",
    "tailwind",
    "tokens",
    "framework-neutral",
    "general",
  ]),
  summary: proseText.optional(),
  examples: z.array(codeExampleSchema).max(20).optional(),
});

export const tokenDefinitionSchema = z.strictObject({
  name: shortLabel,
  authoredValue: tokenValue,
  resolvedValue: tokenValue.optional(),
  category: z.enum([
    "color",
    "typography",
    "spacing",
    "radius",
    "border",
    "shadow",
    "motion",
    "layout",
    "other",
  ]),
  scope: shortLabel.optional(),
  selector: shortLabel.optional(),
  type: shortLabel.optional(),
  description: proseText.optional(),
  reference: tokenValue.optional(),
  isCustomProperty: z.boolean(),
  resolutionStatus: z.enum([
    "literal",
    "resolved",
    "missing",
    "circular",
    "conflict",
    "invalid",
    "max_depth",
  ]),
});
