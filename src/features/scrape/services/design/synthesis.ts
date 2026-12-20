import type { DesignTokenModel } from "~/features/scrape/types/design-model";
import type { RenderDesignMdOptions } from "~/features/scrape/utils/design/md-render";
import { AiClientError } from "~/lib/ai/client";
import { extractJson, looksTruncatedJson } from "~/lib/json-extract";
import { validateSynthesisClaims } from "./synthesis-claims";
import {
  type DesignSynthesis,
  designSynthesisSchema,
  type EvidenceReference,
} from "./synthesis-contract";
import { validateSynthesisValues } from "./synthesis-values";

export type { DesignSynthesis } from "./synthesis-contract";
export {
  buildSynthesisInstruction,
  buildSynthesisPayload,
  designSynthesisSchema,
  synthesisMaxOutputTokens,
} from "./synthesis-contract";

export interface SynthesisValidationIssue {
  code: "unknown-reference" | "unknown-value" | "unsupported-claim" | "schema";
  detail: string;
}

/**
 * Checks every citation resolves to a real model entry, that no prose repeats
 * a value the model never measured, and that no rule claims a scope the capture
 * cannot support. This gate keeps a plausible-looking fabrication out of the
 * document.
 */
export function validateSynthesis(
  synthesis: DesignSynthesis,
  model: DesignTokenModel,
): SynthesisValidationIssue[] {
  const issues: SynthesisValidationIssue[] = [];
  if (synthesis.theme !== "unknown" && synthesis.theme !== model.theme) {
    issues.push({
      code: "unsupported-claim",
      detail: `Synthesis reports a ${synthesis.theme} theme, but the measured appearance is ${model.theme}.`,
    });
  }
  const sizes: Record<EvidenceReference["kind"], number> = {
    color: model.colors.length,
    typography: model.typography.length,
    typeface: model.typefaces.length,
    spacing: model.spacing.length,
    radius: model.radii.length,
  };
  const check = (references: EvidenceReference[], context: string): void => {
    for (const reference of references) {
      const limit = sizes[reference.kind];
      if (reference.index >= limit) {
        issues.push({
          code: "unknown-reference",
          detail: `${context} cites ${reference.kind}[${reference.index}] but the model has ${limit} entries of that kind.`,
        });
      }
    }
  };
  for (const pattern of synthesis.componentPatterns) {
    check(pattern.references, `Component pattern "${pattern.name}"`);
  }
  for (const rule of synthesis.dos) check(rule.references, `Do rule "${rule.rule}"`);
  for (const rule of synthesis.donts) check(rule.references, `Don't rule "${rule.rule}"`);

  const prose = [
    synthesis.essence,
    synthesis.overview,
    synthesis.identityNarrative,
    ...synthesis.componentPatterns.map((pattern) => pattern.description),
    ...synthesis.layoutPrinciples,
    ...synthesis.imageryNotes,
    ...synthesis.implementationGuidance,
    ...synthesis.dos.map((rule) => rule.rule),
    ...synthesis.donts.map((rule) => rule.rule),
    ...synthesis.limitations,
  ];
  issues.push(...validateSynthesisValues(prose, model));
  issues.push(
    ...validateSynthesisClaims(
      [
        ...synthesis.dos.map((rule) => rule.rule),
        ...synthesis.donts.map((rule) => rule.rule),
        ...synthesis.implementationGuidance,
        ...synthesis.componentPatterns.map((pattern) => pattern.description),
      ],
      model,
    ),
  );
  return issues;
}

/** Maps validated synthesis onto the pure renderer options. */
export function synthesisToRenderOptions(
  synthesis: DesignSynthesis,
  model: DesignTokenModel,
): RenderDesignMdOptions {
  const describe = (reference: EvidenceReference): string => {
    switch (reference.kind) {
      case "color": {
        const color = model.colors[reference.index];
        return color ? `color ${color.value} (${color.role})` : "color";
      }
      case "typography": {
        const entry = model.typography[reference.index];
        return entry ? `type ${entry.role} ${entry.fontSize}/${entry.fontWeight}` : "type";
      }
      case "typeface": {
        const typeface = model.typefaces[reference.index];
        return typeface ? `typeface ${typeface.family}` : "typeface";
      }
      case "spacing": {
        const token = model.spacing[reference.index];
        return token ? `spacing ${token.value} for ${token.purpose}` : "spacing";
      }
      default: {
        const token = model.radii[reference.index];
        return token ? `radius ${token.value} for ${token.purpose}` : "radius";
      }
    }
  };
  return {
    essence: synthesis.essence,
    overview: synthesis.overview,
    theme: synthesis.theme,
    identityNarrative: synthesis.identityNarrative,
    componentPatterns: synthesis.componentPatterns.map((pattern) => ({
      name: pattern.name,
      description: pattern.description,
      evidence: pattern.references.map(describe).join("; "),
    })),
    layoutPrinciples: synthesis.layoutPrinciples,
    imageryNotes: synthesis.imageryNotes,
    implementationGuidance: synthesis.implementationGuidance,
    limitations: synthesis.limitations,
  };
}

export type SynthesisCause =
  | "truncated"
  | "invalid_json"
  | "schema"
  | "unknown_reference"
  | "unknown_value"
  | "unsupported_claim"
  | "provider"
  | "timeout"
  | "cancelled"
  | "empty"
  | "unconfigured";

/** Maps a failure to a typed cause from evidence, never from guessing. */
export function classifySynthesisCause(error: unknown, signal?: AbortSignal): SynthesisCause {
  if (signal?.aborted) return "cancelled";
  if (error instanceof AiClientError) {
    switch (error.kind) {
      case "aborted":
        return "cancelled";
      case "timeout":
        return "timeout";
      case "empty":
        return "empty";
      case "too-long":
        return "truncated";
      default:
        return "provider";
    }
  }
  const raw = error instanceof Error ? error.message : String(error ?? "");
  if (/abort|cancel/i.test(raw)) return "cancelled";
  if (/timeout|timed out|ETIMEDOUT|deadline|stalled|batas waktu/i.test(raw)) return "timeout";
  if (/empty response|zero chunks|respons kosong/i.test(raw)) return "empty";
  return "provider";
}

/** Fixed safe detail strings; raw provider messages are never persisted. */
export function enrichmentDetailForCause(cause: SynthesisCause, safeDetail?: string): string {
  switch (cause) {
    case "truncated":
      return "The AI response was truncated before it finished.";
    case "invalid_json":
      return "The AI response was not valid JSON.";
    case "schema":
      return safeDetail ?? "The AI response did not match the analysis schema.";
    case "unknown_reference":
      return safeDetail ?? "The AI response cited evidence that is not available in the model.";
    case "unknown_value":
      return safeDetail ?? "The AI response mentioned a value that was not measured.";
    case "unsupported_claim":
      return safeDetail ?? "The AI response claimed a rule broader than the measured evidence.";
    case "timeout":
      return "AI synthesis exceeded the time limit.";
    case "cancelled":
      return "AI synthesis was cancelled.";
    case "empty":
      return "The AI provider returned an empty response.";
    case "unconfigured":
      return "AI enrichment is not configured.";
    default:
      return "The AI provider did not complete the request.";
  }
}

export interface SynthesisOutcome {
  synthesis: DesignSynthesis | null;
  status: "applied" | "unavailable";
  detail?: string;
  cause?: SynthesisCause;
}

function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const sanitized = text.replace(/,(\s*[}\]])/g, "$1");
    try {
      return JSON.parse(sanitized);
    } catch {
      return null;
    }
  }
}

/**
 * Parses and validates a model response. Fenced or prose-wrapped JSON objects
 * are unwrapped, but any schema or evidence violation rejects the synthesis
 * outright so a fabricated value never reaches the document.
 */
export function parseSynthesisResponse(
  response: string,
  model: DesignTokenModel,
  outcome?: { finishReason?: string; rawFinishReason?: string },
): SynthesisOutcome {
  if (outcome?.finishReason === "length" || outcome?.rawFinishReason?.toLowerCase() === "length") {
    return {
      synthesis: null,
      status: "unavailable",
      detail: enrichmentDetailForCause("truncated"),
      cause: "truncated",
    };
  }
  const direct = response.trim();
  let parsed: unknown = tryParseJson(direct);
  if (parsed === null) {
    const extracted = extractJson(response);
    if (extracted !== direct) parsed = tryParseJson(extracted);
  }
  if (parsed === null) {
    if (looksTruncatedJson(response)) {
      return {
        synthesis: null,
        status: "unavailable",
        detail: enrichmentDetailForCause("truncated"),
        cause: "truncated",
      };
    }
    return {
      synthesis: null,
      status: "unavailable",
      detail: enrichmentDetailForCause("invalid_json"),
      cause: "invalid_json",
    };
  }
  const result = designSynthesisSchema.safeParse(parsed);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const fieldPath = firstIssue?.path?.join(".") || "root";
    const diagnostic = firstIssue
      ? `The synthesis response did not match the schema at ${fieldPath}: ${firstIssue.message}`
      : "The AI response did not match the analysis schema.";
    return {
      synthesis: null,
      status: "unavailable",
      detail: enrichmentDetailForCause("schema", diagnostic.slice(0, 500)),
      cause: "schema",
    };
  }
  const issues = validateSynthesis(result.data, model);
  if (issues.length) {
    return {
      synthesis: null,
      status: "unavailable",
      detail: (issues[0]?.detail ?? enrichmentDetailForCause("unknown_reference")).slice(0, 500),
      cause:
        issues[0]?.code === "unsupported-claim"
          ? "unsupported_claim"
          : issues[0]?.code === "unknown-value"
            ? "unknown_value"
            : "unknown_reference",
    };
  }
  return { synthesis: result.data, status: "applied" };
}
