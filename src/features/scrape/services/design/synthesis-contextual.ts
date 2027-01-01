import { z } from "zod";
import {
  designPaintRoleSchema,
  supportsSemanticRole,
} from "~/features/scrape/types/design-language";
import type { SynthesisEvidence, SynthesisValidationIssue } from "./synthesis";
import { findUnsupportedClaims } from "./synthesis-claims";
import type { DesignSynthesis } from "./synthesis-contract";
import { buildEvidenceVocabulary, findUnsupportedValues } from "./synthesis-values";

const contextualSchema = z.object({
  visualEvidence: z
    .object({ regions: z.array(z.object({ mediaIndex: z.number().int().nonnegative() })) })
    .optional(),
  contextual: z
    .object({
      aliases: z.array(
        z.object({ id: z.string(), role: designPaintRoleSchema, paint: z.string() }),
      ),
      paints: z.array(z.object({ id: z.string(), value: z.string() })),
      typography: z.array(
        z.object({ id: z.string(), properties: z.record(z.string(), z.string()) }),
      ),
      components: z.array(
        z.object({
          id: z.string(),
          sharedRootStyles: z.record(z.string(), z.string()).optional(),
          variants: z.array(
            z.object({
              id: z.string(),
              parts: z.array(
                z.object({
                  styles: z.record(z.string(), z.string()),
                  paints: z.record(z.string(), z.string()),
                  typography: z.string().optional(),
                }),
              ),
            }),
          ),
        }),
      ),
    })
    .optional(),
});

export function validateContextualSynthesis(
  synthesis: DesignSynthesis,
  evidence: SynthesisEvidence,
): SynthesisValidationIssue[] {
  const issues: SynthesisValidationIssue[] = [];
  const { contextual, visualEvidence } = contextualSchema.parse(JSON.parse(evidence.payload));
  for (const [index, interpretation] of (synthesis.artDirection ?? []).entries()) {
    const path = `artDirection.${index}`;
    if (
      !visualEvidence?.regions.some((region) => region.mediaIndex === interpretation.mediaIndex) ||
      !evidence.model.language?.views[0]?.media[interpretation.mediaIndex]
    ) {
      issues.push({
        code: "unknown-reference",
        path,
        detail: "Art direction requires a supplied visual region.",
      });
      continue;
    }
    for (const detail of findUnsupportedValues(interpretation.description, evidence.vocabulary))
      issues.push({ code: "unknown-value", path, detail });
  }
  for (const [index, binding] of (synthesis.semanticBindings ?? []).entries()) {
    const alias = contextual?.aliases.find((alias) => alias.id === binding.alias);
    if (
      !alias ||
      !contextual?.paints.some((paint) => paint.id === alias.paint) ||
      !supportsSemanticRole(alias.role, binding.role)
    ) {
      issues.push({
        code: "unsupported-claim",
        path: `semanticBindings.${index}`,
        detail: "Semantic binding must resolve to an appropriate observed paint use.",
      });
    }
  }
  for (const [index, interpretation] of (synthesis.families ?? []).entries()) {
    const family = contextual?.components.find((family) => family.id === interpretation.family);
    const variants = family?.variants.filter(
      (variant) => !interpretation.variant || variant.id === interpretation.variant,
    );
    if (!variants?.length) {
      issues.push({
        code: "unknown-reference",
        path: `families.${index}`,
        detail: "Component family or variant was not in the supplied evidence.",
      });
      continue;
    }
    const parts = variants.flatMap((variant) => variant.parts);
    const paintIds = new Set(parts.flatMap((part) => Object.values(part.paints)));
    const typeIds = new Set(parts.flatMap((part) => (part.typography ? [part.typography] : [])));
    const vocabulary = buildEvidenceVocabulary(
      JSON.stringify({
        parts,
        sharedRootStyles: family?.sharedRootStyles,
        colors: contextual?.paints.filter((paint) => paintIds.has(paint.id)),
        typography: contextual?.typography.filter((type) => typeIds.has(type.id)),
      }),
    );
    for (const detail of findUnsupportedValues(interpretation.description, vocabulary))
      issues.push({ code: "unknown-value", path: `families.${index}.description`, detail });
    for (const detail of findUnsupportedClaims(interpretation.description, evidence.model, false))
      issues.push({ code: "unsupported-claim", path: `families.${index}.description`, detail });
  }
  return issues;
}
