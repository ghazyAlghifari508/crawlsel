import { describe, expect, it } from "vitest";
import { buildFixtureModel, FIXTURE } from "~/features/scrape/tests/design-fixture";
import type { VisualEvidence } from "~/features/scrape/types/design-evidence";
import { buildDesignModel } from "../../services/design/model";
import {
  designModelFromEvidence,
  inspectorFromEvidence,
  inspectorFromModel,
  parseDesignMd,
} from "./md-inspector";
import { renderDesignMd } from "./md-render";

function ctaEvidence(): VisualEvidence {
  const element = (selector: string) => ({
    selector,
    role: "cta",
    text: "Start free",
    width: 120,
    height: 44,
    properties: {
      "background-color": "rgb(10, 20, 30)",
      "border-radius": "8px",
      padding: "12px",
      margin: "0px",
      "font-family": "Example, serif",
      "font-size": "16px",
      "font-weight": "500",
    },
  });
  return {
    version: 1,
    sourceUrl: "https://example.test/",
    capturedAt: "2026-12-20T00:00:00.000Z",
    viewport: { width: 1440, height: 900 },
    elements: [
      element("body:nth-child(1) > button:nth-child(1)"),
      element("body:nth-child(1) > button:nth-child(2)"),
    ],
    fonts: [],
    limitations: [],
  };
}

describe("inspector from validated evidence", () => {
  it("reads the same structured model as the document", () => {
    const model = buildFixtureModel();
    const markdown = renderDesignMd(model, { enrichmentUnavailable: true });
    const inspector = inspectorFromEvidence(FIXTURE, markdown);
    expect(inspector?.verification).toBe("observed");
    expect(inspector?.colors.map((color) => color.value)).toEqual(
      model.colors.map((color) => color.value),
    );
    expect(inspector?.typography.map((entry) => entry.size)).toEqual(
      model.typography.map((entry) => entry.fontSize),
    );
    expect(inspector?.radii.map((token) => token.value)).toEqual(
      model.radii.map((token) => token.value),
    );
    expect(inspector?.spacing.map((token) => token.value)).toEqual(
      model.spacing.map((token) => token.value),
    );
  });

  it("curates repeated radius and padding into purpose-named tokens", () => {
    const model = inspectorFromEvidence(ctaEvidence());
    expect(model?.radii).toHaveLength(1);
    expect(model?.radii[0]).toMatchObject({ value: "8px", label: "Buttons", frequency: 2 });
    const padding = model?.spacing.filter((token) => token.value === "12px");
    expect(padding).toHaveLength(1);
    expect(padding?.[0]).toMatchObject({ label: "Action padding", frequency: 2 });
    const action = model?.colors.find((color) => color.roleClass === "accent");
    expect(action?.value).toBe("#0a141e");
    expect(model?.colors.some((color) => color.roleClass === "brand")).toBe(false);
    expect(model?.dos.some((rule) => rule.rule.includes("8px"))).toBe(true);
    expect(model?.dos.every((rule) => rule.evidence.length > 0)).toBe(true);
  });

  it("leaves guidance empty when no repeated pattern exists", () => {
    const single = ctaEvidence();
    const model = inspectorFromEvidence({ ...single, elements: single.elements.slice(0, 1) });
    expect(model?.dos).toEqual([]);
    expect(model?.donts).toEqual([]);
  });

  it("refuses evidence paired with a document from another capture", () => {
    const evidence = ctaEvidence();
    const mismatched = renderDesignMd(buildDesignModel(evidence), {
      enrichmentUnavailable: true,
    })
      .replaceAll("#0a141e", "#ff0000")
      .replaceAll("16px", "99px")
      .replaceAll("12px", "99px")
      .replaceAll("8px", "99px");
    expect(designModelFromEvidence(evidence, mismatched)).toBeNull();
    expect(
      inspectorFromEvidence(evidence, "# Something else - Style Reference\n\nUnrelated text."),
    ).toBeNull();
    expect(designModelFromEvidence(evidence, undefined)).not.toBeNull();
  });

  it("never claims observed verification without valid evidence", () => {
    for (const value of [null, undefined, {}, "not evidence", []]) {
      expect(inspectorFromEvidence(value, "# Doc\n")).toBeNull();
    }
  });

  it("merges multi-capture inspector values with capture counts", () => {
    const mobile = structuredClone(FIXTURE);
    mobile.viewport = { width: 390, height: 844 };
    mobile.colorScheme = "light";
    for (const entry of mobile.elements) {
      if (entry.role === "cta") entry.properties["border-radius"] = "16px";
    }
    const evidence: VisualEvidence = {
      ...structuredClone(FIXTURE),
      colorScheme: "light",
      additionalViews: [mobile],
    };
    const model = buildDesignModel(evidence);
    const markdown = renderDesignMd(model, { enrichmentUnavailable: true });
    const inspector = inspectorFromEvidence(evidence, markdown);
    expect(inspector?.colors.every((color) => color.captures === 2)).toBe(true);
    expect(
      inspector?.components.some(
        (component) =>
          component.name === "Buttons and CTAs" &&
          component.variants.some((variant) =>
            variant.characteristics.some((characteristic) => characteristic.value === "16px"),
          ),
      ),
    ).toBe(true);
    const mobileOnly = inspectorFromModel(model, "observed", { viewIds: [2] });
    expect(mobileOnly.radii.some((token) => token.value === "16px")).toBe(true);
    expect(mobileOnly.radii.some((token) => token.value === "8px")).toBe(false);
  });
});

describe("archived DESIGN.md parser", () => {
  const archived = `# Acme - Style Reference
> A crisp ledger console.

**Theme:** light

Overview paragraph.

## Tokens - Colors
| Name | Value | Token | Role |
| --- | --- | --- | --- |
| Canvas | #ffffff | --color-canvas | Page background |
| Cobalt | #155eef | --color-cobalt | Primary CTA |

## Tokens - Typography
| Style | Family | Size | Weight | Line Height |
| --- | --- | --- | --- | --- |
| Display | Inter | 48px | 700 | 1.1 |

## Tokens - Spacing & Shapes
Base unit: 4px.

| Token | Value |
| --- | --- |
| space-1 | 4px |

| Radius | Value |
| --- | --- |
| radius-md | 8px |

## Components
### Hero Display
Role and anatomy.

## Do's and Don'ts
- Do use observed colors.
- Don't copy the brand logo.

## Surfaces
| Level | Name | Value | Purpose |
| --- | --- | --- | --- |
| 0 | Canvas | #ffffff | Base |

## Limitations & Confidence Notes
Single page analyzed.
`;

  it("parses archived sections and always labels the result unverified", () => {
    const model = parseDesignMd(archived);
    expect(model.verification).toBe("unverified");
    expect(model.title).toBe("Acme - Style Reference");
    expect(model.essence).toBe("A crisp ledger console.");
    expect(model.theme).toBe("light");
    expect(model.colors.map((color) => color.value)).toEqual(["#ffffff", "#155eef"]);
    expect(model.typography[0]).toMatchObject({
      role: "Display",
      family: "Inter",
      size: "48px",
      weight: "700",
    });
    expect(model.typefaces[0]?.family).toBe("Inter");
    expect(model.spacing[0]).toMatchObject({ label: "space-1", value: "4px" });
    expect(model.radii[0]).toMatchObject({ label: "radius-md", value: "8px" });
    expect(model.baseUnitPx).toBe(4);
    expect(model.components[0]?.name).toBe("Hero Display");
    expect(model.dos).toHaveLength(1);
    expect(model.donts).toHaveLength(1);
    expect(model.limitations).toContain("Single page analyzed.");
  });

  it("omits missing optional sections instead of inventing values", () => {
    const model = parseDesignMd("# Bare - Style Reference\n");
    expect(model.title).toBe("Bare - Style Reference");
    expect(model.theme).toBe("unknown");
    expect(model.colors).toEqual([]);
    expect(model.typography).toEqual([]);
    expect(model.spacing).toEqual([]);
    expect(model.baseUnitPx).toBeNaN();
  });
});
