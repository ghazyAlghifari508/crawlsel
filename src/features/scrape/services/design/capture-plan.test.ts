import { describe, expect, it } from "vitest";
import { FIXTURE } from "~/features/scrape/tests/design-fixture";
import type { ValidatedVisualEvidence } from "~/features/scrape/types/design-evidence";
import type { DesignSettings } from "~/features/scrape/types/request";
import { buildDesignCapturePlan, mergeDesignEvidence } from "./capture-plan";

const settings = (overrides: Partial<DesignSettings> = {}): DesignSettings => ({
  viewport: "desktop",
  theme: "auto",
  depth: "standard",
  focus: "complete",
  codeReference: "both",
  ...overrides,
});

function view(overrides: Partial<ValidatedVisualEvidence> = {}): ValidatedVisualEvidence {
  return { ...structuredClone(FIXTURE), colorScheme: "auto", ...overrides };
}

describe("design capture plan", () => {
  it("captures each requested viewport and color-scheme combination independently", () => {
    const plan = buildDesignCapturePlan(
      settings({ viewport: "both", theme: "both", depth: "detailed" }),
    );
    expect(plan).toHaveLength(4);
    expect(plan.map((entry) => [entry.viewport.width, entry.colorScheme ?? "auto"])).toEqual([
      [1440, "light"],
      [1440, "dark"],
      [390, "light"],
      [390, "dark"],
    ]);
    expect(buildDesignCapturePlan(settings({ viewport: "mobile", theme: "dark" }))).toEqual([
      expect.objectContaining({
        viewport: { width: 390, height: 844 },
        colorScheme: "dark",
      }),
    ]);
    expect(buildDesignCapturePlan(settings())).toEqual([
      expect.objectContaining({
        viewport: { width: 1440, height: 900 },
        label: "1440x900, browser preference auto",
      }),
    ]);
    expect(buildDesignCapturePlan(settings()).every((entry) => !("colorScheme" in entry))).toBe(
      true,
    );
  });

  it("preserves capture context and adds truthful theme limitations", () => {
    const light = view({ colorScheme: "light", viewport: { width: 1440, height: 900 } });
    const darkSame = view({ colorScheme: "dark", viewport: { width: 1440, height: 900 } });
    const merged = mergeDesignEvidence([light, darkSame], settings({ theme: "both" }));
    expect(merged.settings?.theme).toBe("both");
    expect(merged.additionalViews).toHaveLength(1);
    expect(merged.additionalViews?.[0]?.colorScheme).toBe("dark");
    expect(merged.limitations).toContain(
      "Theme capture sets only the browser prefers-color-scheme preference. Site theme controls, cookies and stored preferences are not changed; a requested scheme does not prove site support.",
    );
    expect(merged.limitations.some((note) => /unchanged between light and dark/i.test(note))).toBe(
      true,
    );

    const different = view({ colorScheme: "dark" });
    for (const element of different.elements) {
      element.properties["background-color"] = "rgb(0, 0, 0)";
    }
    const mobileLight = structuredClone(FIXTURE);
    mobileLight.colorScheme = "light";
    mobileLight.viewport = { width: 390, height: 844 };
    for (const element of mobileLight.elements) {
      if (element.role === "cta") element.properties["border-radius"] = "16px";
    }
    const mobileDark = structuredClone(mobileLight);
    mobileDark.colorScheme = "dark";
    for (const element of mobileDark.elements) {
      element.properties["background-color"] = "rgb(0, 0, 0)";
    }
    const mergedDifferent = mergeDesignEvidence(
      [light, different, mobileLight, mobileDark],
      settings({ viewport: "both", theme: "both" }),
    );
    expect(
      mergedDifferent.limitations.some((note) => /unchanged between light and dark/i.test(note)),
    ).toBe(false);
    expect(mergedDifferent.additionalViews).toHaveLength(3);
  });

  it("rejects an empty evidence set", () => {
    expect(() => mergeDesignEvidence([], settings())).toThrow(
      expect.objectContaining({ code: "CAPTURE_FAILED" }),
    );
  });

  it("compares light/dark styles non-positionally so sampling-order shifts do not create false diffs", () => {
    const light = view({ colorScheme: "light", viewport: { width: 1440, height: 900 } });
    const darkReordered = view({ colorScheme: "dark", viewport: { width: 1440, height: 900 } });
    darkReordered.elements = [...darkReordered.elements].reverse();
    const merged = mergeDesignEvidence([light, darkReordered], settings({ theme: "both" }));
    expect(merged.limitations.some((note) => /unchanged between light and dark/i.test(note))).toBe(
      true,
    );
  });
});
