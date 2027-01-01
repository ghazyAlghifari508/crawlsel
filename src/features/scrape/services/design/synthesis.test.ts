import { describe, expect, it } from "vitest";
import { buildFixtureModel, FIXTURE } from "~/features/scrape/tests/design-fixture";
import {
  DESIGN_SYNTHESIS_DETAIL_MAX_CHARS,
  DESIGN_SYNTHESIS_PAYLOAD_MAX_CHARS,
} from "~/features/scrape/types/limits";
import { AiClientError } from "~/lib/ai/client";
import { buildDesignModel } from "./model";
import {
  buildSynthesisEvidence,
  buildSynthesisInstruction,
  classifySynthesisCause,
  designSynthesisSchema,
  enrichmentDetailForCause,
  parseSynthesisResponse,
  synthesisMaxOutputTokens,
  validateSynthesis,
} from "./synthesis";
import { buildSynthesisPayload } from "./synthesis-payload";

const model = buildFixtureModel();
const evidence = buildSynthesisEvidence(model);

function synthesis(overrides: Record<string, unknown> = {}) {
  return {
    essence: "A measured interface.",
    overview: "Hierarchy comes from a measured type scale.",
    identityNarrative: "One measured action colour leads the page.",
    componentPatterns: [],
    layoutPrinciples: [],
    implementationGuidance: [],
    limitations: [],
    ...overrides,
  };
}

function issuesFor(overrides: Record<string, unknown>, against = evidence) {
  return validateSynthesis(designSynthesisSchema.parse(synthesis(overrides)), against);
}

describe("synthesis contract and payload", () => {
  it("instructs evidence citation and forbids invented measurements", () => {
    const instruction = buildSynthesisInstruction();
    expect(instruction).toMatch(/never invent/i);
    expect(instruction).toMatch(/cite evidence/i);
    expect(instruction).toMatch(/json/i);
    expect(instruction).toMatch(/responsive, hover, focus/i);
    expect(instruction).toMatch(/untrusted/i);
    expect(buildSynthesisInstruction("detailed")).toMatch(/detailed analysis/i);
  });

  it("sends a bounded indexed payload without page text, selectors or property names", () => {
    const serialized = buildSynthesisPayload(model);
    const payload = JSON.parse(serialized);
    expect(payload.colors[0]).toHaveProperty("index", 0);
    expect(payload.typography[0]).toHaveProperty("index", 0);
    expect(payload.spacing[0]).toHaveProperty("index", 0);
    expect(payload.radii[0]).toHaveProperty("index", 0);
    expect(payload.sourceUrl).toBeUndefined();
    expect(serialized).not.toContain("https://acme.example/pricing");
    expect(serialized).not.toContain("Pricing that scales with your team");
    expect(serialized).not.toContain("Every plan includes");
    expect(serialized).not.toContain("--color-primary");
    expect(serialized).not.toContain("nth-child");
    expect(synthesisMaxOutputTokens()).toBeGreaterThan(0);
  });

  it("truncates oversized payload arrays and marks payloadTruncated", () => {
    const huge = structuredClone(model);
    const component = huge.observedComponents[0];
    if (!component) throw new Error("Fixture needs an observed component");
    huge.observedComponents = Array.from({ length: 30 }, (_, index) => ({
      ...component,
      name: `Component ${index}`,
      sharedCharacteristics: Array.from({ length: 40 }, () => ({
        label: "Padding",
        value: "z".repeat(400),
      })),
    }));
    const serialized = buildSynthesisPayload(huge);
    expect(serialized.length).toBeLessThanOrEqual(DESIGN_SYNTHESIS_PAYLOAD_MAX_CHARS);
    expect(JSON.parse(serialized).payloadTruncated).toBe(true);
  });

  it("rejects unknown fields and requires evidence references on patterns", () => {
    expect(designSynthesisSchema.safeParse(synthesis({ inventedField: 1 })).success).toBe(false);
    expect(
      designSynthesisSchema.safeParse(
        synthesis({
          componentPatterns: [{ name: "Action", description: "Solid.", references: [] }],
        }),
      ).success,
    ).toBe(false);
  });

  it("keeps AI prose on one line so it cannot forge Markdown structure", () => {
    const parsed = designSynthesisSchema.parse(
      synthesis({ overview: "## Injected\n\n```css\nbody {}\n```" }),
    );
    expect(parsed.overview.startsWith("#")).toBe(false);
    expect(parsed.overview).not.toContain("\n");
  });
});

describe("evidence-constrained synthesis validation", () => {
  it("accepts a response that cites only real evidence entries", () => {
    expect(
      issuesFor({
        componentPatterns: [
          {
            name: "Action",
            description: "Solid measured fill.",
            references: [{ kind: "color", index: 0 }],
          },
        ],
      }),
    ).toEqual([]);
  });

  it("rejects invented references, values and unsupported claims", () => {
    expect(
      issuesFor({
        componentPatterns: [
          { name: "X", description: "Y.", references: [{ kind: "color", index: 999 }] },
        ],
      }).some((issue) => issue.code === "unknown-reference"),
    ).toBe(true);
    for (const overview of [
      "The accent is #123456 per the design.",
      "Use font family: Garamond for headings.",
      "Set headings in Playfair Display.",
      "Headings use the Helvetica Neue typeface.",
      'The "Roboto" font carries the body copy.',
      "Set the radius to 93%.",
      "Use 13px gaps between cards.",
    ])
      expect(issuesFor({ overview }).map((issue) => issue.code)).toEqual(["unknown-value"]);
    for (const guidance of [
      "All buttons use 8px radius at every viewport, including hover.",
      "Adopt the dark theme throughout.",
    ])
      expect(
        issuesFor({ implementationGuidance: [guidance] }).some(
          (issue) => issue.code === "unsupported-claim",
        ),
      ).toBe(true);
  });

  // Each sentence below is a real response fragment the previous validator
  // rejected as a fabricated value.
  it("accepts typography prose that names no unmeasured family", () => {
    for (const limitation of [
      "Computed font-family stacks are reported; the rendered glyph font is not verified.",
      "The computed font-family is a stack, and the font actually used for glyphs is not confirmed.",
      "Use the listed font-family stack as measured evidence only.",
      "The observed font stacks include Inter and sans-serif.",
      "Typefaces and load status of declared font resources are unverified.",
      "Do not introduce a font family outside the measured set of Inter.",
      "The Body font and the UI font share one family.",
    ])
      expect(issuesFor({ limitations: [limitation] })).toEqual([]);
  });

  it("accepts values the evidence contains, including viewport and component sizes", () => {
    const grid = buildDesignModel({
      ...structuredClone(FIXTURE),
      elements: FIXTURE.elements.map((element) =>
        element.role === "nav"
          ? {
              ...element,
              properties: {
                ...element.properties,
                display: "grid",
                "grid-template-columns": "94px 1252px 94px",
              },
            }
          : element,
      ),
    });
    expect(
      issuesFor(
        {
          overview: "At the 1440px capture the navigation is 64px tall on a 1252px track.",
          implementationGuidance: [
            "Keep the #101828 text colour.",
            "Set headings in Inter.",
            "Use 8px radius for the measured action buttons in the captured viewport.",
          ],
        },
        buildSynthesisEvidence(grid),
      ),
    ).toEqual([]);
  });

  it("lets a scoped claim name one side of a measured padding shorthand", () => {
    const shorthand = buildSynthesisEvidence(
      buildDesignModel({
        ...structuredClone(FIXTURE),
        elements: FIXTURE.elements.map((element) =>
          element.role === "nav"
            ? { ...element, properties: { ...element.properties, padding: "0px 12px" } }
            : element,
        ),
      }),
    );
    expect(
      issuesFor({ implementationGuidance: ["Navigation uses 12px padding."] }, shorthand),
    ).toEqual([]);
    // Measured elsewhere on the page, but never on navigation.
    expect(
      issuesFor({ implementationGuidance: ["Navigation uses 64px padding."] }, shorthand).map(
        (issue) => issue.code,
      ),
    ).toEqual(["unsupported-claim"]);
    expect(
      issuesFor({ implementationGuidance: ["All navigation uses 0px padding."] }, shorthand).map(
        (issue) => issue.code,
      ),
    ).toEqual(["unsupported-claim"]);
  });

  it("accepts target adaptations without treating them as source measurements", () => {
    expect(
      issuesFor({
        implementationGuidance: [
          "For the target project, provide keyboard focus states.",
          "For the target project, use cards with 8px radius.",
        ],
      }),
    ).toEqual([]);
    expect(
      issuesFor({
        implementationGuidance: ["For the target project, use cards with 93px radius."],
      }),
    ).toEqual(expect.arrayContaining([expect.objectContaining({ code: "unknown-value" })]));
    expect(issuesFor({ overview: "The source has disabled states." })).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "unsupported-claim" })]),
    );
  });

  it("distinguishes new interaction recommendations from source claims in the same field", () => {
    expect(
      issuesFor({
        implementationGuidance: [
          "Define hover, focus, disabled and loading states using the observed palette.",
          "Build pressed states for the new product with the captured color values.",
        ],
      }),
    ).toEqual([]);
    expect(
      issuesFor({
        implementationGuidance: [
          "Provide focus treatment because the reference has disabled states.",
        ],
      }),
    ).toEqual(expect.arrayContaining([expect.objectContaining({ code: "unsupported-claim" })]));
  });

  it("accepts statements that deny an unmeasured state", () => {
    expect(
      issuesFor({
        implementationGuidance: [
          "Hover states were not measured, so decide them as a new product choice.",
          "Do not assume responsive behaviour.",
          "No dark theme was captured.",
        ],
      }),
    ).toEqual([]);
  });

  it("preserves evidence references for validated component interpretation", () => {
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
    const accepted = parseSynthesisResponse(JSON.stringify(parsed), evidence);
    expect(accepted.status).toBe("applied");
    expect(accepted.synthesis?.componentPatterns[0]?.references).toEqual([
      { kind: "color", index: 0 },
    ]);
  });
});

describe("synthesis response parsing and failure causes", () => {
  it("accepts fenced JSON and trailing commas", () => {
    const fenced = `\`\`\`json\n${JSON.stringify(synthesis())}\n\`\`\``;
    expect(parseSynthesisResponse(fenced, evidence).status).toBe("applied");
    const trailing = JSON.stringify(synthesis()).replace("}", ",}");
    expect(parseSynthesisResponse(trailing, evidence).status).toBe("applied");
  });

  it("degrades invalid, truncated and schema-invalid responses with exact causes", () => {
    expect(parseSynthesisResponse("not json at all", evidence)).toMatchObject({
      status: "unavailable",
      cause: "invalid_json",
      synthesis: null,
    });
    expect(parseSynthesisResponse('{"essence":"unfinished', evidence)).toMatchObject({
      cause: "truncated",
    });
    expect(
      parseSynthesisResponse(JSON.stringify(synthesis()), evidence, { finishReason: "length" }),
    ).toMatchObject({ cause: "truncated" });
    expect(
      parseSynthesisResponse(JSON.stringify({ essence: "missing fields" }), evidence),
    ).toMatchObject({ cause: "schema" });
    expect(
      parseSynthesisResponse(
        JSON.stringify(
          synthesis({
            componentPatterns: [
              { name: "X", description: "Y.", references: [{ kind: "shadow", index: 0 }] },
            ],
          }),
        ),
        evidence,
      ),
    ).toMatchObject({ cause: "schema" });
    const unknown = parseSynthesisResponse(
      JSON.stringify(synthesis({ overview: "Use font family: Garamond." })),
      evidence,
    );
    expect(unknown).toMatchObject({ cause: "unknown_value" });
    expect(unknown.issues?.[0]?.path).toBe("overview");
  });

  it("classifies provider, authentication, rate limit, timeout and cancellation causes", () => {
    const signal = new AbortController();
    expect(classifySynthesisCause(new AiClientError("timeout"))).toBe("timeout");
    expect(classifySynthesisCause(new AiClientError("empty"))).toBe("empty");
    expect(classifySynthesisCause(new AiClientError("aborted"))).toBe("cancelled");
    expect(classifySynthesisCause(new AiClientError("provider"))).toBe("provider");
    expect(classifySynthesisCause(new AiClientError("authentication"))).toBe("authentication");
    expect(classifySynthesisCause(new AiClientError("rate-limited"))).toBe("rate_limited");
    expect(classifySynthesisCause(new AiClientError("unsupported-output"))).toBe(
      "unsupported_output",
    );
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
