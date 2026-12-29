import { describe, expect, it } from "vitest";
import { buildFixtureModel, FIXTURE } from "~/features/scrape/tests/design-fixture";
import type {
  VisualElementEvidence,
  VisualEvidence,
} from "~/features/scrape/types/design-evidence";
import { buildDesignModel } from "./model";
import { deriveModelGuidelines } from "./model-guidance";
import { inferTheme } from "./model-observation";

function element(
  properties: Record<string, string>,
  overrides: Partial<VisualElementEvidence> = {},
): VisualElementEvidence {
  return {
    selector: "body:nth-child(1) > div:nth-child(1)",
    role: "element",
    text: "Sample",
    width: 100,
    height: 40,
    properties,
    ...overrides,
  };
}

function mobileCapture(): VisualEvidence {
  const mobile = structuredClone(FIXTURE);
  mobile.viewport = { width: 390, height: 844 };
  mobile.colorScheme = "light";
  for (const entry of mobile.elements) {
    if (entry.role === "cta") entry.properties["border-radius"] = "16px";
    if (entry.role === "h1") entry.properties["font-size"] = "32px";
  }
  return mobile;
}

function darkCapture(): VisualEvidence {
  const dark = structuredClone(FIXTURE);
  dark.colorScheme = "dark";
  for (const entry of dark.elements) {
    entry.properties["background-color"] = "rgb(0, 0, 0)";
    entry.properties.color = "rgb(255, 255, 255)";
  }
  return dark;
}

describe("design model construction", () => {
  it("builds a deterministic, evidence-backed model without mutating evidence", () => {
    const before = structuredClone(FIXTURE);
    const first = buildFixtureModel();
    const second = buildFixtureModel();
    expect(second).toEqual(first);
    expect(FIXTURE).toEqual(before);
    expect(first.version).toBe(2);
    expect(first.theme).toBe("light");
    expect(first.colors.length).toBeGreaterThan(0);
    expect(first.typography.length).toBeGreaterThan(0);
    expect(first.typefaces[0]?.family).toBe("Inter");
    expect(first.radii.some((token) => token.value === "8px" && token.purpose === "Buttons")).toBe(
      true,
    );
    expect(first.spacing.some((token) => token.purpose === "Container max-width")).toBe(true);
    expect(
      first.observedComponents.some((component) => component.name === "Buttons and CTAs"),
    ).toBe(true);
    expect(first.elevation.length).toBeGreaterThan(0);
    expect(first.surfaces.length).toBeGreaterThan(0);
    expect(first.measurementProvenance.elements).toBe(FIXTURE.elements.length);
  });

  it("keeps guideline output evidence-backed and within twenty rules", () => {
    const model = buildFixtureModel();
    const total = model.guidelines.dos.length + model.guidelines.donts.length;
    expect(total).toBeLessThanOrEqual(20);
    for (const rule of [...model.guidelines.dos, ...model.guidelines.donts]) {
      expect(rule.evidence.trim().length).toBeGreaterThan(0);
    }
    const capped = deriveModelGuidelines(FIXTURE, [], [], [], []);
    expect(capped.dos.length + capped.donts.length).toBeLessThanOrEqual(20);
  });
});

describe("multi-context model isolation", () => {
  it("keeps capture contexts separate and records measured differences", () => {
    const combined: VisualEvidence = {
      ...structuredClone(FIXTURE),
      colorScheme: "light",
      settings: {
        viewport: "both",
        theme: "light",
        depth: "standard",
        focus: "complete",
        codeReference: "both",
      },
      additionalViews: [mobileCapture()],
    };
    const before = structuredClone(combined);
    const model = buildDesignModel(combined);
    expect(model.views).toHaveLength(2);
    expect(model.views?.[0]?.model.radii.some((token) => token.value === "16px")).toBe(false);
    expect(model.views?.[1]?.model.radii.some((token) => token.value === "16px")).toBe(true);
    expect(model.capturedViews).toHaveLength(2);
    const changes = model.comparisons?.filter((entry) => entry.kind === "responsive") ?? [];
    expect(
      changes.some(
        (entry) =>
          entry.role === "cta" &&
          entry.property === "border-radius" &&
          entry.values.map((value) => value.value).join(",") === "8px,16px",
      ),
    ).toBe(true);
    expect(combined).toEqual(before);
    expect(model.views?.map((view) => view.observedTheme)).toEqual(["light", "light"]);
  });

  it("reports theme differences only when the rendered appearance actually changed", () => {
    const evidence: VisualEvidence = {
      ...structuredClone(FIXTURE),
      colorScheme: "light",
      additionalViews: [darkCapture()],
    };
    const model = buildDesignModel(evidence);
    expect(model.views?.map((view) => view.observedTheme)).toEqual(["light", "dark"]);
    expect(model.comparisons?.some((entry) => entry.kind === "theme")).toBe(true);
    expect(model.comparisons?.some((entry) => entry.kind === "responsive")).toBe(false);

    const unchanged: VisualEvidence = {
      ...structuredClone(FIXTURE),
      colorScheme: "light",
      additionalViews: [{ ...structuredClone(FIXTURE), colorScheme: "dark" }],
    };
    const unchangedModel = buildDesignModel(unchanged);
    expect(unchangedModel.views?.map((view) => view.observedTheme)).toEqual(["light", "light"]);
    expect(unchangedModel.comparisons?.filter((entry) => entry.kind === "theme")).toEqual([]);
    expect(
      unchangedModel.limitations.some((note) =>
        /measured appearance could not be established/i.test(note),
      ),
    ).toBe(false);
  });

  it("reports a requested dark preference that rendered light as unverified", () => {
    const requestedDark: VisualEvidence = {
      ...structuredClone(FIXTURE),
      colorScheme: "light",
      additionalViews: [{ ...structuredClone(FIXTURE), colorScheme: "dark" }],
    };
    const model = buildDesignModel(requestedDark);
    expect(
      model.limitations.some((note) =>
        /dark browser preference was requested.*rendered light/i.test(note),
      ),
    ).toBe(true);
  });

  it("does not compare captures with changed content", () => {
    const mobile = mobileCapture();
    for (const entry of mobile.elements) entry.text = "Different content";
    const model = buildDesignModel({
      ...structuredClone(FIXTURE),
      colorScheme: "light",
      additionalViews: [mobile],
    });
    expect(model.comparisons).toEqual([]);
  });
});

describe("honest limitations and focus", () => {
  it("does not infer theme from translucent or non-canvas backgrounds", () => {
    expect(
      inferTheme({
        ...FIXTURE,
        elements: [element({ "background-color": "rgba(0, 0, 0, 0.1)" }, { role: "canvas" })],
      }),
    ).toBe("unknown");
    expect(
      inferTheme({
        ...FIXTURE,
        elements: [element({ "background-color": "rgb(255, 255, 255)" }, { role: "body" })],
      }),
    ).toBe("unknown");
  });

  it("documents single surfaces, translucent surfaces and unsupported colour spaces", () => {
    const single = buildDesignModel({
      ...FIXTURE,
      elements: [
        element({ "background-color": "rgb(255, 255, 255)" }, { role: "canvas" }),
        element({ "background-color": "rgb(255, 255, 255)" }, { role: "section" }),
      ],
    });
    expect(single.surfaces).toHaveLength(1);
    expect(single.limitations.some((note) => /single surface/i.test(note))).toBe(true);

    const translucent = buildDesignModel({
      ...FIXTURE,
      elements: [
        element({ "background-color": "rgba(21, 94, 239, 0.5)" }, { role: "canvas" }),
        element({ "background-color": "rgba(21, 94, 239, 0.5)" }, { role: "section" }),
      ],
    });
    expect(translucent.limitations.some((note) => /translucent/i.test(note))).toBe(true);

    const oklch = buildDesignModel({
      ...FIXTURE,
      elements: [
        element({ "background-color": "oklch(0.7 0.1 250)" }, { role: "section" }),
        element({ "background-color": "oklch(0.7 0.1 250)" }, { role: "section" }),
      ],
    });
    expect(oklch.colors.some((color) => color.value === "oklch(0.7 0.1 250)")).toBe(true);
    expect(oklch.limitations.some((note) => /omitted from tokens/i.test(note))).toBe(false);
  });

  it("produces no fabricated tokens from sparse evidence", () => {
    const sparse = buildDesignModel({
      ...FIXTURE,
      elements: [element({}, { role: "element", text: "" })],
      fonts: [],
      limitations: ["Sparse fixture capture."],
    });
    expect(sparse.colors).toEqual([]);
    expect(sparse.typography).toEqual([]);
    expect(sparse.radii).toEqual([]);
    expect(sparse.spacing).toEqual([]);
    expect(sparse.surfaces).toEqual([]);
    expect(sparse.observedComponents).toEqual([]);
    expect(sparse.limitations).toContain("Sparse fixture capture.");
  });

  it("respects visual-tokens and components focus", () => {
    const tokensOnly = buildDesignModel({
      ...structuredClone(FIXTURE),
      settings: {
        viewport: "desktop",
        theme: "auto",
        depth: "standard",
        focus: "visual-tokens",
        codeReference: "both",
      },
    });
    expect(tokensOnly.observedComponents).toEqual([]);

    const componentsOnly = buildDesignModel({
      ...structuredClone(FIXTURE),
      settings: {
        viewport: "desktop",
        theme: "auto",
        depth: "standard",
        focus: "components",
        codeReference: "both",
      },
    });
    expect(componentsOnly.observedComponents.length).toBeGreaterThan(0);
    expect(componentsOnly.measurementProvenance.elements).toBeLessThan(FIXTURE.elements.length);
  });
});
