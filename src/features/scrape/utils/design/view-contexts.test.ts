import { describe, expect, it } from "vitest";
import { FIXTURE } from "~/features/scrape/tests/design-fixture";
import type { VisualEvidence } from "~/features/scrape/types/design-evidence";
import { buildDesignModel } from "../../services/design/model";
import { renderDesignMd } from "./md-render";
import {
  designCaptureScopes,
  designThemeNotice,
  designThemeOptions,
  designThemeReport,
  designViewportOptions,
  scopedDesignMd,
  selectedViewIds,
  viewportKeyForWidth,
} from "./view-contexts";

function capture(options: {
  width?: number;
  height?: number;
  colorScheme?: "auto" | "light" | "dark";
  rendered?: "light" | "dark" | "unknown";
}): VisualEvidence {
  const view = structuredClone(FIXTURE);
  view.viewport = { width: options.width ?? 1440, height: options.height ?? 900 };
  view.colorScheme = options.colorScheme ?? "light";
  const canvas = view.elements.find((entry) => entry.role === "canvas");
  if (canvas) {
    if (options.rendered === "dark") canvas.properties["background-color"] = "rgb(0, 0, 0)";
    if (options.rendered === "unknown")
      canvas.properties["background-color"] = "rgb(128, 128, 128)";
  }
  return view;
}

function run(settings: {
  viewport: "desktop" | "mobile" | "both";
  theme: "auto" | "light" | "dark" | "both";
  views: VisualEvidence[];
}): VisualEvidence {
  const [first, ...rest] = settings.views;
  if (!first) throw new Error("A run needs at least one capture");
  return {
    ...first,
    settings: {
      viewport: settings.viewport,
      theme: settings.theme,
      depth: "standard",
      focus: "complete",
      codeReference: "both",
    },
    additionalViews: rest,
  };
}

describe("measured viewport contexts", () => {
  it("offers no switcher for a single viewport and names widths honestly", () => {
    expect(designViewportOptions(buildDesignModel(FIXTURE))).toEqual([]);
    expect(viewportKeyForWidth(390)).toBe("mobile");
    expect(viewportKeyForWidth(834)).toBe("tablet");
    expect(viewportKeyForWidth(1440)).toBe("desktop");
  });

  it("offers only captured viewport classes", () => {
    const mobile = structuredClone(FIXTURE);
    mobile.viewport = { width: 390, height: 844 };
    mobile.colorScheme = "light";
    const evidence: VisualEvidence = {
      ...structuredClone(FIXTURE),
      colorScheme: "light",
      additionalViews: [mobile],
    };
    const model = buildDesignModel(evidence);
    expect(designViewportOptions(model).map((option) => option.label)).toEqual([
      "Desktop",
      "Mobile",
    ]);
    expect(designViewportOptions(model).map((option) => option.detail)).toEqual([
      "1440x900",
      "390x844",
    ]);
    expect(selectedViewIds(model, { viewport: "mobile", theme: null })).toEqual([2]);
  });
});

describe("verified observed themes", () => {
  it("offers both themes only when the canvas really rendered both", () => {
    const light = capture({ colorScheme: "light", rendered: "light" });
    const dark = capture({ colorScheme: "dark", rendered: "dark" });
    const evidence = run({ viewport: "desktop", theme: "both", views: [light, dark] });
    const model = buildDesignModel(evidence);
    expect(designThemeOptions(model, "desktop")).toEqual(["light", "dark"]);
    expect(designThemeNotice(model, "desktop")).toBeNull();
    expect(designThemeReport(model, "desktop")).toEqual({
      verified: ["light", "dark"],
      unverified: [],
      captureMissing: false,
    });
  });

  it("never fabricates a dark option from a requested dark preference", () => {
    const light = capture({ colorScheme: "light", rendered: "light" });
    const requestedDark = capture({ colorScheme: "dark", rendered: "light" });
    const evidence = run({ viewport: "desktop", theme: "both", views: [light, requestedDark] });
    const model = buildDesignModel(evidence);
    expect(designThemeOptions(model, "desktop")).toEqual([]);
    const report = designThemeReport(model, "desktop");
    expect(report.verified).toEqual(["light"]);
    expect(report.unverified[0]?.requested).toBe("dark");
    expect(designThemeNotice(model, "desktop")?.title).toMatch(/dark theme could not be verified/i);
    expect(
      scopedDesignMd(renderDesignMd(model), designCaptureScopes(model), {
        viewport: null,
        theme: "dark",
      }),
    ).toBeUndefined();
  });

  it("reports an unknown rendered appearance as unverified", () => {
    const evidence = run({
      viewport: "desktop",
      theme: "light",
      views: [capture({ colorScheme: "light", rendered: "unknown" })],
    });
    const model = buildDesignModel(evidence);
    expect(designThemeReport(model, "desktop").verified).toEqual([]);
    expect(designThemeReport(model, "desktop").unverified).toHaveLength(1);
    expect(designThemeNotice(null, "desktop")?.title).toMatch(/could not be verified/i);
  });

  it("scopes the preview document to the selected capture without altering fences", () => {
    const mobile = capture({ width: 390, height: 844, colorScheme: "light", rendered: "light" });
    for (const entry of mobile.elements) {
      if (entry.role === "cta") entry.properties["border-radius"] = "16px";
    }
    const desktop = capture({ colorScheme: "light", rendered: "light" });
    const evidence = run({ viewport: "both", theme: "light", views: [desktop, mobile] });
    const model = buildDesignModel(evidence);
    const document = renderDesignMd(model, { enrichmentUnavailable: true });
    const scopes = designCaptureScopes(model);
    expect(scopes).toHaveLength(2);
    const preview = scopedDesignMd(document, scopes, { viewport: "mobile", theme: null });
    expect(preview).toBeDefined();
    expect(preview).toContain(scopes[1]?.label ?? "Capture 2");
    expect(preview).not.toContain(`### ${scopes[0]?.label}`);
    expect(preview).toContain("```css");
    expect(scopedDesignMd(document, scopes, { viewport: null, theme: null })).toBeUndefined();
    expect(document).toBe(renderDesignMd(model, { enrichmentUnavailable: true }));
  });
});
