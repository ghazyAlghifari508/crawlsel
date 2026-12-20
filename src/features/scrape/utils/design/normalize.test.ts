import { describe, expect, it } from "vitest";
import { FIXTURE } from "~/features/scrape/tests/design-fixture";
import type { VisualElementEvidence } from "~/features/scrape/types/design-evidence";
import {
  classifyColors,
  collectUnsupportedColors,
  normalizeColor,
  normalizeColors,
} from "./normalize-color";
import {
  inferSpacingBaseUnit,
  normalizeElevation,
  normalizeRadii,
  normalizeSpacing,
  normalizeSurfaces,
} from "./normalize-shape";
import { groupTypeSpecimens, normalizeTypefaces, parsePx } from "./normalize-typography";

function element(
  properties: Record<string, string>,
  overrides: Partial<VisualElementEvidence> = {},
): VisualElementEvidence {
  return {
    selector: "body:nth-child(1) > button:nth-child(1)",
    role: "cta",
    text: "Action",
    width: 120,
    height: 44,
    properties,
    ...overrides,
  };
}

describe("color normalization", () => {
  it("merges equivalent spellings and keeps alpha variants distinct", () => {
    expect(normalizeColor("#fff")).toMatchObject({
      hex: "#ffffff",
      css: "#ffffff",
      hasAlpha: false,
    });
    expect(normalizeColor("rgb(255, 255, 255)")).toMatchObject({ hex: "#ffffff", css: "#ffffff" });
    expect(normalizeColor("rgba(255, 255, 255, 0.5)")).toMatchObject({
      hex: "#ffffff",
      hasAlpha: true,
      css: "rgba(255, 255, 255, 0.5)",
    });
    const tokens = normalizeColors([
      element({ color: "#fff" }, { role: "body" }),
      element({ color: "rgb(255, 255, 255)" }, { role: "body" }),
      element({ color: "rgba(255, 255, 255, 0.5)" }, { role: "body" }),
    ]);
    expect(tokens).toHaveLength(2);
    expect(tokens[0]?.usage.frequency).toBe(2);
  });

  it("returns unparsed modern colour spaces and reports them as limitations evidence", () => {
    expect(normalizeColor("oklch(0.7 0.1 250)")).toBeNull();
    const unsupported = collectUnsupportedColors([
      element({ "background-color": "oklch(0.7 0.1 250)" }),
    ]);
    expect(unsupported).toEqual(["oklch(0.7 0.1 250)"]);
  });

  it("classifies roles from measured usage instead of guessing", () => {
    const colors = classifyColors([
      element(
        { "background-color": "rgb(21, 94, 239)" },
        { variables: { "--color-primary": "rgb(21, 94, 239)" } },
      ),
      element(
        { "background-color": "rgb(21, 94, 239)" },
        { selector: "body:nth-child(1) > button:nth-child(2)" },
      ),
    ]);
    expect(colors[0]).toMatchObject({ roleClass: "brand", roleLabel: "Primary action" });

    const single = classifyColors([
      element(
        { "background-color": "rgb(21, 94, 239)" },
        { variables: { "--color-primary": "rgb(21, 94, 239)" } },
      ),
    ]);
    expect(single[0]).toMatchObject({ roleClass: "accent", roleLabel: "Accent" });
  });
});

describe("typography normalization", () => {
  it("parses px and groups type styles into one representative per role", () => {
    expect(parsePx("16px")).toBe(16);
    expect(parsePx("normal")).toBeNaN();
    const elements = structuredClone(FIXTURE.elements);
    const specimens = groupTypeSpecimens(elements);
    const roles = specimens.map((specimen) => specimen.role);
    expect(new Set(roles).size).toBe(roles.length);
    expect(specimens.some((specimen) => specimen.role === "Display")).toBe(true);
    expect(specimens.some((specimen) => specimen.fontFamily.startsWith("Inter"))).toBe(true);
  });

  it("keeps declared font-face evidence separate from glyph verification", () => {
    const specimens = groupTypeSpecimens(FIXTURE.elements, true);
    const faces = normalizeTypefaces(specimens, FIXTURE.fonts);
    expect(faces[0]?.family).toBe("Inter");
    expect(faces[0]?.declaredFaces.length).toBeGreaterThan(0);
    expect(faces[0]?.loadedEvidence).toBe(true);
  });
});

describe("spacing, radius, surface and elevation normalization", () => {
  it("infers a real spacing base unit and curates purpose-named tokens", () => {
    expect(inferSpacingBaseUnit(FIXTURE.elements)).toBeNaN();
    const scaled = [
      element({ padding: "8px" }, { selector: "a:nth-child(1)" }),
      element({ padding: "16px" }, { selector: "a:nth-child(2)" }),
      element({ padding: "24px" }, { selector: "a:nth-child(3)" }),
    ];
    expect(inferSpacingBaseUnit(scaled)).toBe(8);
    const result = normalizeSpacing(FIXTURE.elements);
    expect(result.tokens.some((token) => token.purpose === "Container max-width")).toBe(true);
    expect(result.tokens.some((token) => token.purpose === "Action padding")).toBe(true);
    expect(result.tokens.some((token) => token.value === "0px")).toBe(false);
  });

  it("classifies radius by context and detects geometry-proven pills", () => {
    const radii = normalizeRadii(FIXTURE.elements);
    expect(radii.some((token) => token.purpose === "Buttons" && token.value === "8px")).toBe(true);
    const pillElements = [
      element({ "border-radius": "999px" }, { width: 100, height: 40, selector: "a:nth-child(1)" }),
      element({ "border-radius": "999px" }, { width: 100, height: 40, selector: "a:nth-child(2)" }),
    ];
    const pills = normalizeRadii(pillElements);
    expect(pills[0]?.pill).toBe(true);
  });

  it("normalizes surfaces and elevation without inventing shadows", () => {
    const surfaces = normalizeSurfaces(FIXTURE.elements);
    expect(surfaces.length).toBeGreaterThan(0);
    expect(surfaces.some((surface) => surface.value === "#ffffff")).toBe(true);
    const elevation = normalizeElevation(FIXTURE.elements);
    expect(elevation.length).toBeGreaterThan(0);
    expect(normalizeElevation([element({ "box-shadow": "none" })])).toEqual([]);
  });
});
