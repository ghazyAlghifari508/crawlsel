import { describe, expect, it } from "vitest";
import { buildFixtureModel } from "~/features/scrape/tests/design-fixture";
import {
  DESIGN_SYNTHESIS_DETAIL_MAX_CHARS,
  DESIGN_SYNTHESIS_PAYLOAD_MAX_CHARS,
} from "~/features/scrape/types/limits";
import { AiClientError } from "~/lib/ai/client";
import {
  buildSynthesisInstruction,
  buildSynthesisPayload,
  classifySynthesisCause,
  designSynthesisSchema,
  enrichmentDetailForCause,
  parseSynthesisResponse,
  synthesisMaxOutputTokens,
  synthesisToRenderOptions,
  validateSynthesis,
} from "./synthesis";

const model = buildFixtureModel();

function synthesis(overrides: Record<string, unknown> = {}) {
  return {
    essence: "A measured interface.",
    overview: "Hierarchy comes from a measured type scale.",
    theme: "light" as const,
    identityNarrative: "One measured action colour leads the page.",
    componentPatterns: [],
    layoutPrinciples: [],
    imageryNotes: [],
    implementationGuidance: [],
    dos: [],
    donts: [],
    limitations: [],
    ...overrides,
  };
}

function issuesFor(overrides: Record<string, unknown>) {
  return validateSynthesis(designSynthesisSchema.parse(synthesis(overrides)), model);
}

describe("synthesis contract and payload", () => {
  it("instructs evidence citation and forbids invented measurements", () => {
    const instruction = buildSynthesisInstruction();
    expect(instruction).toMatch(/never invent/i);
    expect(instruction).toMatch(/cite evidence/i);
    expect(instruction).toMatch(/json/i);
    expect(instruction).toMatch(/responsive, hover, focus/i);
    expect(buildSynthesisInstruction("detailed")).toMatch(/detailed analysis/i);
  });

  it("sends a bounded indexed payload without raw page text or custom-property names", () => {
    const payload = JSON.parse(buildSynthesisPayload(model));
    expect(payload.colors[0]).toHaveProperty("index", 0);
    expect(payload.typography[0]).toHaveProperty("index", 0);
    expect(payload.spacing[0]).toHaveProperty("index", 0);
    expect(payload.radii[0]).toHaveProperty("index", 0);
    expect(payload.sourceUrl).toBe("https://acme.example/pricing");
    expect(buildSynthesisPayload(model)).not.toContain("Pricing that scales with your team");
    expect(buildSynthesisPayload(model)).not.toContain("Every plan includes");
    expect(buildSynthesisPayload(model)).not.toContain("--color-primary");
    expect(synthesisMaxOutputTokens()).toBeGreaterThan(0);
  });

  it("truncates oversized payload arrays and marks payloadTruncated", () => {
    const huge = structuredClone(model);
    const component = huge.observedComponents[0];
    if (!component) throw new Error("Fixture needs an observed component");
    const giant = {
      ...component,
      description: "x".repeat(4000),
      evidence: "y".repeat(4000),
      guidance: Array.from({ length: 40 }, () => "z".repeat(400)),
    };
    huge.observedComponents = Array.from({ length: 30 }, (_, index) => ({
      ...giant,
      name: `Component ${index}`,
    }));
    const serialized = buildSynthesisPayload(huge);
    expect(serialized.length).toBeLessThanOrEqual(DESIGN_SYNTHESIS_PAYLOAD_MAX_CHARS);
    expect(JSON.parse(serialized).payloadTruncated).toBe(true);
  });

  it("rejects unknown fields and requires evidence references on rules", () => {
    expect(designSynthesisSchema.safeParse(synthesis({ inventedField: 1 })).success).toBe(false);
    expect(
      designSynthesisSchema.safeParse(
        synthesis({ dos: [{ rule: "Do something.", references: [] }] }),
      ).success,
    ).toBe(false);
  });
});

describe("evidence-constrained synthesis validation", () => {
  it("accepts a response that cites only real model entries", () => {
    const parsed = designSynthesisSchema.parse(
      synthesis({
        componentPatterns: [
          {
            name: "Action",
            description: "Solid measured fill.",
            references: [{ kind: "color", index: 0 }],
          },
        ],
      }),
    );
    expect(validateSynthesis(parsed, model)).toEqual([]);
  });

  it("rejects invented references, values, themes and unsupported claims", () => {
    expect(
      issuesFor({
        dos: [{ rule: "Cite nothing real.", references: [{ kind: "color", index: 999 }] }],
      }).some((issue) => issue.code === "unknown-reference"),
    ).toBe(true);
    expect(
      issuesFor({ overview: "The accent is #123456 per the design." }).some(
        (issue) => issue.code === "unknown-value",
      ),
    ).toBe(true);
    expect(
      issuesFor({ overview: "Use font family: Garamond for headings." }).some(
        (issue) => issue.code === "unknown-value",
      ),
    ).toBe(true);
    expect(
      issuesFor({ implementationGuidance: ["Set headings in Playfair Display."] }).some(
        (issue) => issue.code === "unknown-value",
      ),
    ).toBe(true);
    expect(
      issuesFor({ implementationGuidance: ["Set the radius to 93%."] }).some(
        (issue) => issue.code === "unknown-value",
      ),
    ).toBe(true);
    expect(issuesFor({ theme: "dark" }).some((issue) => issue.code === "unsupported-claim")).toBe(
      true,
    );
    expect(
      issuesFor({
        dos: [
          {
            rule: "All buttons use 8px radius at every viewport, including hover.",
            references: [{ kind: "radius", index: 0 }],
          },
        ],
      }).some((issue) => issue.code === "unsupported-claim"),
    ).toBe(true);
  });

  it("accepts measured values and scoped claims", () => {
    const measured = model.colors[0]?.value ?? "#000000";
    expect(
      issuesFor({
        overview: `The measured action colour is ${measured}.`,
        implementationGuidance: ["Set headings in Inter."],
        dos: [
          {
            rule: "Use 8px radius for the measured action buttons in the captured viewport.",
            references: [{ kind: "radius", index: 0 }],
          },
        ],
      }),
    ).toEqual([]);
  });

  it("maps validated synthesis onto renderer options with evidence labels", () => {
    const parsed = designSynthesisSchema.parse(
      synthesis({
        componentPatterns: [
          {
            name: "Action",
            description: "Solid measured fill.",
            references: [{ kind: "color", index: 0 }],
          },
        ],
      }),
    );
    const options = synthesisToRenderOptions(parsed, model);
    expect(options.componentPatterns?.[0]?.evidence).toContain(model.colors[0]?.value ?? "");
  });
});

describe("synthesis response parsing and failure causes", () => {
  it("accepts fenced JSON and trailing commas", () => {
    const fenced = `\`\`\`json\n${JSON.stringify(synthesis())}\n\`\`\``;
    expect(parseSynthesisResponse(fenced, model).status).toBe("applied");
    const trailing = JSON.stringify(synthesis()).replace("}", ",}");
    expect(parseSynthesisResponse(trailing, model).status).toBe("applied");
  });

  it("degrades invalid, truncated and schema-invalid responses with exact causes", () => {
    expect(parseSynthesisResponse("not json at all", model)).toMatchObject({
      status: "unavailable",
      cause: "invalid_json",
      synthesis: null,
    });
    expect(parseSynthesisResponse('{"essence":"unfinished', model)).toMatchObject({
      cause: "truncated",
    });
    expect(
      parseSynthesisResponse(JSON.stringify(synthesis()), model, { finishReason: "length" }),
    ).toMatchObject({ cause: "truncated" });
    expect(
      parseSynthesisResponse(JSON.stringify({ essence: "missing fields" }), model),
    ).toMatchObject({ cause: "schema" });
    expect(
      parseSynthesisResponse(
        JSON.stringify(synthesis({ overview: "Use font family: Garamond." })),
        model,
      ),
    ).toMatchObject({ cause: "unknown_value" });
    expect(
      parseSynthesisResponse(JSON.stringify(synthesis({ theme: "unknown" })), model).status,
    ).toBe("applied");
  });

  it("classifies provider, timeout, empty and cancellation causes", () => {
    const signal = new AbortController();
    expect(classifySynthesisCause(new AiClientError("timeout"))).toBe("timeout");
    expect(classifySynthesisCause(new AiClientError("empty"))).toBe("empty");
    expect(classifySynthesisCause(new AiClientError("aborted"))).toBe("cancelled");
    expect(classifySynthesisCause(new AiClientError("provider"))).toBe("provider");
    expect(classifySynthesisCause(new Error("ETIMEDOUT"))).toBe("timeout");
    signal.abort();
    expect(classifySynthesisCause(new Error("whatever"), signal.signal)).toBe("cancelled");
  });

  it("never leaks raw provider messages into persisted details", () => {
    const detail = enrichmentDetailForCause("provider", "upstream 500 secret-key");
    expect(detail).not.toContain("upstream 500");
    expect(detail).not.toContain("secret-key");
    expect(detail.length).toBeLessThanOrEqual(DESIGN_SYNTHESIS_DETAIL_MAX_CHARS);
    expect(enrichmentDetailForCause("timeout")).toMatch(/time limit/i);
    expect(enrichmentDetailForCause("unconfigured")).toMatch(/not configured/i);
  });
});
