import { describe, expect, it } from "vitest";
import { copy } from "~/config/copy";
import type { InspectorColorToken } from "~/features/scrape/utils/design/md-inspector";
import { classifyPaletteGroup, groupPaletteColors } from "./inspector-palette";

function color(
  overrides: Partial<InspectorColorToken> & { value: string; role: string },
): InspectorColorToken {
  return {
    name: overrides.role,
    token: "",
    roleClass: "unknown",
    frequency: 1,
    rationale: "",
    confidence: "inferred",
    ...overrides,
  };
}

describe("palette grouping", () => {
  it("uses the measured palette group first and falls back by role class", () => {
    expect(classifyPaletteGroup(color({ value: "#fff", role: "Surface", group: "surface" }))).toBe(
      "surface",
    );
    expect(classifyPaletteGroup(color({ value: "#000", role: "Brand", roleClass: "brand" }))).toBe(
      "brand",
    );
    expect(
      classifyPaletteGroup(color({ value: "#000", role: "State", roleClass: "semantic" })),
    ).toBe("semantic");
    expect(classifyPaletteGroup(color({ value: "#000", role: "Unknown" }))).toBe("other");
  });

  it("groups colors in a stable order with localized labels", () => {
    const groups = groupPaletteColors([
      color({ value: "#111", role: "Neutral", roleClass: "neutral", group: "neutral" }),
      color({ value: "#155eef", role: "Primary action", group: "brand" }),
      color({ value: "#ffffff", role: "Surface", group: "surface" }),
      color({ value: "#fff", role: "Text color", group: "text" }),
    ]);
    expect(groups.map((group) => group.key)).toEqual(["brand", "text", "surface", "neutral"]);
    expect(groups[0]?.label).toBe(copy.designResult.palette.brand);
    expect(groups[0]?.colors[0]?.value).toBe("#155eef");
  });
});
