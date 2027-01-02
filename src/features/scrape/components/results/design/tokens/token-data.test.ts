import { describe, expect, it } from "vitest";
import { buildDesignModel } from "~/features/scrape/services/design/model";
import { FIXTURE } from "~/features/scrape/tests/design-fixture";
import type { ValidatedVisualEvidence } from "~/features/scrape/types/design-evidence";
import {
  isSafeBoxShadow,
  isSafeColor,
  isSafeFontFamily,
  isSafeRadius,
  parseBorderStyle,
  parseSinglePx,
} from "~/lib/css-safety";
import { dedupeRadii, groupMeasuredColors, groupSpacing, resolveScopedTokens } from "./token-data";

describe("css-safety validators", () => {
  it("accepts safe values and rejects CSS injection vectors", () => {
    expect(isSafeColor("#155eef")).toBe(true);
    expect(isSafeColor("rgba(10, 20, 30, 0.5)")).toBe(true);
    expect(isSafeColor("red; background:url(x)")).toBe(false);
    expect(isSafeRadius("8px 8px 0px 0px")).toBe(true);
    expect(isSafeRadius("12px / 6px")).toBe(true);
    expect(isSafeRadius("-4px")).toBe(false);
    expect(isSafeBoxShadow("0 2px 8px rgba(0,0,0,0.4)")).toBe(true);
    expect(isSafeBoxShadow("none")).toBe(false);
    expect(isSafeBoxShadow("url(evil)")).toBe(false);
    expect(isSafeFontFamily('"Inter Variable", sans-serif')).toBe(true);
    expect(isSafeFontFamily("Inter; color: red")).toBe(false);
    expect(parseBorderStyle("solid")).toBe("solid");
    expect(parseBorderStyle("unknown")).toBeUndefined();
    expect(parseSinglePx("3.35544e+07px")).toBe(33554400);
    expect(parseSinglePx("0px 40px")).toBeNaN();
  });
});

describe("token-data helpers", () => {
  it("groups colors by measured usage and orders spacing numerically per property", () => {
    const model = buildDesignModel(FIXTURE);
    const scoped = resolveScopedTokens(model);
    const colorGroups = groupMeasuredColors(scoped.colors);
    expect(colorGroups.length).toBeGreaterThan(0);
    expect(colorGroups.every((group) => group.colors.length > 0)).toBe(true);

    const spacingGroups = groupSpacing([
      {
        purpose: "Measured spacing",
        property: "padding",
        value: "24px",
        valuePx: 24,
        frequency: 2,
        roles: ["section"],
        onScale: false,
        confidence: "observed",
      },
      {
        purpose: "Measured spacing",
        property: "padding",
        value: "8px",
        valuePx: 8,
        frequency: 5,
        roles: ["cta"],
        onScale: false,
        confidence: "observed",
      },
      {
        purpose: "Element gap",
        property: "gap",
        value: "12px",
        valuePx: 12,
        frequency: 3,
        roles: ["nav"],
        onScale: false,
        confidence: "observed",
      },
    ]);
    expect(spacingGroups.map((group) => group.property)).toEqual(["padding", "gap"]);
    expect(spacingGroups[0]?.tokens.map((t) => t.value)).toEqual(["8px", "24px"]);
    expect(spacingGroups[0]?.maxPx).toBe(24);
  });

  it("merges duplicate radii while keeping pill vs exact distinct", () => {
    const merged = dedupeRadii([
      {
        purpose: "Buttons",
        value: "8px",
        valuePx: 8,
        frequency: 2,
        roles: ["cta"],
        scope: "",
        confidence: "observed",
      },
      {
        purpose: "Navigation",
        value: "8px",
        valuePx: 8,
        frequency: 3,
        roles: ["nav"],
        scope: "",
        confidence: "observed",
      },
      {
        purpose: "Buttons",
        value: "9999px",
        valuePx: 9999,
        frequency: 1,
        roles: ["cta"],
        scope: "",
        confidence: "observed",
        pill: true,
      },
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({ value: "8px", frequency: 5, roles: ["cta", "nav"] });
    expect(merged[1]).toMatchObject({ value: "9999px", pill: true });
  });

  it("preserves borders and text-style metadata when scoping multi-capture views", () => {
    const desktop = structuredClone(FIXTURE);
    desktop.colorScheme = "light";
    for (const element of desktop.elements) {
      if (element.role === "cta") {
        element.properties["border-top-width"] = "1px";
        element.properties["border-top-style"] = "solid";
        element.properties["border-top-color"] = "rgb(20, 30, 40)";
      }
      if (element.role === "h1") {
        element.properties["text-transform"] = "uppercase";
      }
    }
    const mobile = structuredClone(desktop);
    mobile.viewport = { width: 390, height: 844 };
    for (const element of mobile.elements) {
      if (element.role === "cta") element.properties["border-radius"] = "20px";
    }
    const combined: ValidatedVisualEvidence = {
      ...desktop,
      additionalViews: [mobile],
    };
    const model = buildDesignModel(combined);
    const mobileScoped = resolveScopedTokens(model, [2]);
    expect(mobileScoped.radii.some((r) => r.value === "20px")).toBe(true);
    expect(mobileScoped.borders.length).toBeGreaterThan(0);
    expect(mobileScoped.typography.some((t) => t.textTransform === "uppercase")).toBe(true);
  });
});
