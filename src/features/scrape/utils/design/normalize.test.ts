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
import { radiusShape } from "./radius-geometry";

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

  it("preserves modern colors, alpha and gamut and reports only unsupported input", () => {
    for (const value of [
      "#f00",
      "rgb(100% 0% 0%)",
      "hsl(0 100% 50%)",
      "hwb(0 0% 0%)",
      "lab(50 20 30)",
      "lch(50 20 30)",
      "oklch(0.7 0.1 250)",
      "oklab(0.282444 0.0192893 -0.0233315)",
      "oklab(0.755256 0.1233 0.0960409)",
    ])
      expect(normalizeColor(value)).not.toBeNull();
    const translucent = "oklab(0.96695 -0.000229478 -0.00284159 / 0.06)";
    expect(normalizeColor(translucent)).toMatchObject({
      css: translucent,
      a: 0.06,
      hasAlpha: true,
    });
    const wide = "color(display-p3 1 0 0 / 0.6)";
    expect(normalizeColor(wide)).toMatchObject({
      css: wide,
      a: 0.6,
      inSrgbGamut: false,
      hex: null,
    });
    expect(normalizeColor("transparent")).toMatchObject({ a: 0, isNoOp: true });
    expect(normalizeColor("rgb(10foo 0 0)")).toBeNull();
    expect(normalizeColor("rgb(255 0 0 garbage)")).toBeNull();
    expect(normalizeColor("rgb(")).toBeNull();
    expect(
      normalizeColors(
        ["#f00", "rgb(100% 0% 0%)", "hsl(0 100% 50%)"].map((color) => element({ color })),
      ),
    ).toHaveLength(1);
    expect(
      normalizeColors([wide, "rgba(255, 0, 0, 0.6)"].map((color) => element({ color }))),
    ).toHaveLength(2);
    expect(
      collectUnsupportedColors([
        element({ color: translucent }),
        element({ color: "color(invalid 0 0 0)" }),
      ]),
    ).toEqual(["color(invalid 0 0 0)"]);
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
  it("parses px and groups repeated styles while preserving distinct combinations", () => {
    expect(parsePx("16px")).toBe(16);
    expect(parsePx("normal")).toBeNaN();
    const elements = structuredClone(FIXTURE.elements);
    const specimens = groupTypeSpecimens(elements);
    expect(specimens.some((specimen) => specimen.frequency > 1)).toBe(true);
    expect(
      new Set(
        specimens.map((specimen) =>
          [
            specimen.fontFamily,
            specimen.fontSize,
            specimen.fontWeight,
            specimen.lineHeight,
            specimen.letterSpacing,
            specimen.fontStyle,
            specimen.textTransform,
          ].join("|"),
        ),
      ).size,
    ).toBe(specimens.length);
    expect(specimens.some((specimen) => specimen.role === "Display")).toBe(true);
    expect(specimens.some((specimen) => specimen.fontFamily.startsWith("Inter"))).toBe(true);
  });

  it("keeps declared font-face evidence separate from glyph verification", () => {
    const specimens = groupTypeSpecimens(FIXTURE.elements);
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
    expect(radiusShape("12px", 100, 40)).toBe("exact");
    expect(radiusShape("3.35544e+07px", 100, 40)).toBe("pill");
    expect(radiusShape("9999px", 40, 40)).toBe("circle");
    expect(radiusShape("50%", 100, 40)).toBe("ellipse");
    expect(radiusShape("50%", 40, 40)).toBe("circle");
    expect(radiusShape("50% / 50%", 100, 40)).toBe("ellipse");
    expect(radiusShape("12px 12px 0px 0px", 100, 40)).toBe("exact");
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
