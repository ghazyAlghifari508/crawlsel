import type { DesignTokenModel } from "~/features/scrape/types/design-model";
import type { DesignVisualCapture } from "~/features/scrape/types/design-visual";
import type { RenderDesignMdOptions } from "~/features/scrape/utils/design/md-render";
import { AiClientError } from "~/lib/ai/client";
import { extractJson, looksTruncatedJson } from "~/lib/json-extract";
import { findUnsupportedClaims } from "./synthesis-claims";
import { validateContextualSynthesis } from "./synthesis-contextual";
import {
  type DesignSynthesis,
  designSynthesisSchema,
  type EvidenceReference,
} from "./synthesis-contract";
import { buildSynthesisPayload } from "./synthesis-payload";
import {
  buildEvidenceVocabulary,
  type EvidenceVocabulary,
  findUnsupportedValues,
} from "./synthesis-values";

export type { DesignSynthesis } from "./synthesis-contract";
export {
  buildSynthesisInstruction,
  designSynthesisSchema,
  synthesisMaxOutputTokens,
} from "./synthesis-contract";

export interface SynthesisValidationIssue {
  code: "unknown-reference" | "unknown-value" | "unsupported-claim" | "schema";
  /** Response field the issue was found in, e.g. "componentPatterns.0.description". */
  path: string;
  detail: string;
}

/** The evidence sent for one capture, plus the vocabulary used to check the reply. */
export interface SynthesisEvidence {
  model: DesignTokenModel;
  payload: string;
  vocabulary: EvidenceVocabulary;
}

export function buildSynthesisEvidence(
  model: DesignTokenModel,
  visual?: DesignVisualCapture,
): SynthesisEvidence {
  const payload = buildSynthesisPayload(model, visual);
  return { model, payload, vocabulary: buildEvidenceVocabulary(payload) };
}

/**
 * Checks every citation resolves to an evidence entry, that no prose repeats a
 * value the evidence never contained, and that no sentence claims a scope the
 * capture cannot support.
 */
export function validateSynthesis(
  synthesis: DesignSynthesis,
  evidence: SynthesisEvidence,
): SynthesisValidationIssue[] {
  const issues: SynthesisValidationIssue[] = validateContextualSynthesis(synthesis, evidence);
  const { counts } = evidence.vocabulary;
  for (const [patternIndex, pattern] of synthesis.componentPatterns.entries()) {
    for (const reference of pattern.references) {
      const limit = counts[reference.kind];
      if (reference.index >= limit)
        issues.push({
          code: "unknown-reference",
          path: `componentPatterns.${patternIndex}.references`,
          detail: `Component pattern "${pattern.name}" cites ${reference.kind}[${reference.index}] but the evidence has ${limit} entries of that kind.`,
        });
    }
  }

  const fields: [path: string, text: string, claims: boolean][] = [
    ["essence", synthesis.essence, true],
    ["overview", synthesis.overview, true],
    ["identityNarrative", synthesis.identityNarrative, true],
    ...synthesis.componentPatterns.flatMap((pattern, index): [string, string, boolean][] => [
      [`componentPatterns.${index}.name`, pattern.name, false],
      [`componentPatterns.${index}.description`, pattern.description, true],
    ]),
    ...synthesis.layoutPrinciples.map((text, index): [string, string, boolean] => [
      `layoutPrinciples.${index}`,
      text,
      true,
    ]),
    ...synthesis.implementationGuidance.map((text, index): [string, string, boolean] => [
      `implementationGuidance.${index}`,
      text,
      true,
    ]),
    ...synthesis.limitations.map((text, index): [string, string, boolean] => [
      `limitations.${index}`,
      text,
      false,
    ]),
  ];
  for (const [path, text, claims] of fields) {
    for (const detail of findUnsupportedValues(text, evidence.vocabulary))
      issues.push({ code: "unknown-value", path, detail });
    if (!claims) continue;
    for (const detail of findUnsupportedClaims(
      text,
      evidence.model,
      path.startsWith("implementationGuidance."),
    ))
      issues.push({ code: "unsupported-claim", path, detail });
  }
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
    identityNarrative: synthesis.identityNarrative,
    componentPatterns: synthesis.componentPatterns.map((pattern) => ({
      name: pattern.name,
      description: pattern.description,
      evidence: pattern.references.map(describe).join("; "),
    })),
    layoutPrinciples: synthesis.layoutPrinciples,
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
  | "invalid_document"
  | "provider"
  | "authentication"
  | "rate_limited"
  | "unsupported_output"
  | "unsupported_input"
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
      case "authentication":
        return "authentication";
      case "rate-limited":
        return "rate_limited";
      case "unsupported-output":
        return "unsupported_output";
      case "unsupported-input":
        return "unsupported_input";
      default:
        return "provider";
    }
  }
  const raw = error instanceof Error ? error.message : String(error ?? "");
  if (/abort|cancel/i.test(raw)) return "cancelled";
  if (/timeout|timed out|ETIMEDOUT|deadline|stalled/i.test(raw)) return "timeout";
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
    case "invalid_document":
      return "The enriched document did not pass document validation.";
    case "timeout":
      return "AI synthesis exceeded the time limit.";
    case "cancelled":
      return "AI synthesis was cancelled.";
    case "empty":
      return "The AI provider returned an empty response.";
    case "authentication":
      return "The AI provider rejected the configured credentials.";
    case "rate_limited":
      return "The AI provider rate limit was reached.";
    case "unsupported_output":
      return "The AI provider rejected the structured output request.";
    case "unsupported_input":
      return "The AI provider rejected the visual input.";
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
  /** Every validation problem, used for diagnostics and the repair request. */
  issues?: SynthesisValidationIssue[];
}

function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    try {
      return JSON.parse(text.replace(/,(\s*[}\]])/g, "$1"));
    } catch {
      return null;
    }
  }
}

function parseSynthesisJson(response: string): unknown {
  const direct = response.trim();
  const parsed = tryParseJson(direct);
  if (parsed !== null) return parsed;
  const extracted = extractJson(response);
  return extracted === direct ? null : tryParseJson(extracted);
}

function rejected(
  cause: SynthesisCause,
  issues: SynthesisValidationIssue[] = [],
): SynthesisOutcome {
  return {
    synthesis: null,
    status: "unavailable",
    cause,
    detail: enrichmentDetailForCause(cause, issues[0]?.detail).slice(0, 500),
    ...(issues.length ? { issues } : {}),
  };
}

const ISSUE_CAUSES: Record<SynthesisValidationIssue["code"], SynthesisCause> = {
  "unknown-reference": "unknown_reference",
  "unknown-value": "unknown_value",
  "unsupported-claim": "unsupported_claim",
  schema: "schema",
};

/**
 * Parses and validates a model response. Fenced or prose-wrapped JSON objects
 * are unwrapped, but any schema or evidence violation rejects the synthesis
 * outright so a fabricated value never reaches the document.
 */
export function parseSynthesisResponse(
  response: string,
  evidence: SynthesisEvidence,
  outcome?: { finishReason?: string; rawFinishReason?: string },
): SynthesisOutcome {
  if (outcome?.finishReason === "length" || outcome?.rawFinishReason?.toLowerCase() === "length")
    return rejected("truncated");
  const parsed = parseSynthesisJson(response);
  if (parsed === null) return rejected(looksTruncatedJson(response) ? "truncated" : "invalid_json");
  const result = designSynthesisSchema.safeParse(parsed);
  if (!result.success) {
    return rejected(
      "schema",
      result.error.issues.map((issue) => {
        const path = issue.path.join(".") || "root";
        return {
          code: "schema",
          path,
          detail: `The synthesis response did not match the schema at ${path}: ${issue.message}`,
        };
      }),
    );
  }
  const issues = validateSynthesis(result.data, evidence);
  const first = issues[0];
  if (first) return rejected(ISSUE_CAUSES[first.code], issues);
  return { synthesis: result.data, status: "applied" };
}

/** A fully parsed response can retain independent optional interpretations after removing rejected items. */
export function retainSupportedInterpretations(
  response: string,
  evidence: SynthesisEvidence,
  outcome: SynthesisOutcome,
): SynthesisOutcome {
  if (outcome.status !== "unavailable" || !outcome.issues?.length) return outcome;
  const parsed = designSynthesisSchema.safeParse(parseSynthesisJson(response));
  if (!parsed.success) return outcome;
  const rejectedBindings = new Set<number>();
  const rejectedFamilies = new Set<number>();
  const rejectedArt = new Set<number>();
  for (const issue of outcome.issues) {
    const match = /^(semanticBindings|families|artDirection)\.(\d+)(?:\.|$)/.exec(issue.path);
    if (!match) return outcome;
    const index = Number(match[2]);
    if (match[1] === "semanticBindings") rejectedBindings.add(index);
    else if (match[1] === "families") rejectedFamilies.add(index);
    else rejectedArt.add(index);
  }
  const synthesis: DesignSynthesis = {
    ...parsed.data,
    semanticBindings: parsed.data.semanticBindings.filter(
      (_, index) => !rejectedBindings.has(index),
    ),
    families: parsed.data.families.filter((_, index) => !rejectedFamilies.has(index)),
    artDirection: parsed.data.artDirection.filter((_, index) => !rejectedArt.has(index)),
  };
  if (validateSynthesis(synthesis, evidence).length) return outcome;
  return { status: "applied", synthesis, issues: outcome.issues };
}
