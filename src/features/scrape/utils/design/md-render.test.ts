import { describe, expect, it } from "vitest";
import { buildFixtureModel, FIXTURE } from "~/features/scrape/tests/design-fixture";
import type { VisualEvidence } from "~/features/scrape/types/design-evidence";
import { designSettingsSchema } from "~/features/scrape/types/request";
import { buildDesignModel } from "../../services/design/model";
import { inspectorFromEvidence } from "./md-inspector";
import { DESIGN_MD_SECTIONS, renderDesignMd, validateDesignMd } from "./md-render";

const model = buildFixtureModel();
const markdown = renderDesignMd(model);

function multiCapture(): VisualEvidence {
  const mobile = structuredClone(FIXTURE);
  mobile.viewport = { width: 390, height: 844 };
  mobile.colorScheme = "light";
  for (const entry of mobile.elements) {
    if (entry.role === "cta") entry.properties["border-radius"] = "16px";
    if (entry.role === "h1") entry.properties["font-size"] = "32px";
  }
  return { ...structuredClone(FIXTURE), colorScheme: "light", additionalViews: [mobile] };
}

describe("canonical DESIGN.md renderer", () => {
  it("renders required sections in canonical order and passes its validator", () => {
    expect(validateDesignMd(markdown)).toEqual([]);
    const headings = [...markdown.matchAll(/^##\s+(.*)$/gm)]
      .map((match) => (match[1] ?? "").trim())
      .filter((heading) => (DESIGN_MD_SECTIONS as readonly string[]).includes(heading));
    const ranks = headings.map((heading) =>
      (DESIGN_MD_SECTIONS as readonly string[]).indexOf(heading),
    );
    expect(ranks).toEqual([...ranks].sort((left, right) => left - right));
    expect(headings).toContain("Overview & Capture Confidence");
    expect(headings).toContain("AI Agent Implementation Guide");
    expect(headings).toContain("Foundations / Shared Tokens");
    expect(headings).toContain("Component Specifications");
    expect(headings).toContain("Do's & Don'ts");
    expect(headings).toContain("Coverage & Important Limitations");
  });

  it("uses only measured values and never replays captured page copy", () => {
    expect(markdown).toContain(model.colors[0]?.value ?? "missing-color");
    expect(markdown).toContain(model.radii.find((token) => token.value === "8px")?.value ?? "8px");
    expect(markdown).toContain("`1200px`");
    for (const text of [
      "Pricing that scales with your team",
      "Every plan includes the full component library.",
      "Trusted by product teams",
    ]) {
      expect(markdown).not.toContain(text);
    }
  });

  it("produces balanced fences, valid hex values and unique token names", () => {
    expect((markdown.match(/^```/gm)?.length ?? 0) % 2).toBe(0);
    for (const match of markdown.matchAll(/#[0-9a-f]+/gi)) {
      expect([4, 7, 9]).toContain(match[0].length);
    }
    const blocks = [...markdown.matchAll(/```css\n([\s\S]*?)```/g)].map((match) => match[1] ?? "");
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) {
      const names = [...block.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((match) => match[1] ?? "");
      expect(names.length).toBeGreaterThan(0);
      expect(new Set(names).size).toBe(names.length);
      for (const name of names) expect(name).toMatch(/^--[a-z0-9-]+$/);
    }
    expect(validateDesignMd(markdown).filter((issue) => issue.code === "duplicate-token")).toEqual(
      [],
    );
  });

  it("emits CSS and Tailwind v4 sections according to codeReference", () => {
    const baseSettings = {
      viewport: "desktop" as const,
      theme: "auto" as const,
      depth: "standard" as const,
      focus: "complete" as const,
    };
    const cssOnly = renderDesignMd({
      ...model,
      settings: designSettingsSchema.parse({ ...baseSettings, codeReference: "css" }),
    });
    expect(cssOnly).toContain(":root {");
    expect(cssOnly).not.toContain("@theme {");
    expect(validateDesignMd(cssOnly)).toEqual([]);

    const tailwindOnly = renderDesignMd({
      ...model,
      settings: designSettingsSchema.parse({ ...baseSettings, codeReference: "tailwind-v4" }),
    });
    expect(tailwindOnly).toContain("@theme {");
    expect(tailwindOnly).not.toContain(":root {");
    expect(validateDesignMd(tailwindOnly)).toEqual([]);

    const both = renderDesignMd({
      ...model,
      settings: designSettingsSchema.parse({ ...baseSettings, codeReference: "both" }),
    });
    expect(both).toContain(":root {");
    expect(both).toContain("@theme {");
  });

  it("respects extraction focus without inventing sections", () => {
    const baseSettings = {
      viewport: "desktop" as const,
      theme: "auto" as const,
      depth: "standard" as const,
      codeReference: "both" as const,
    };
    const tokensOnly = renderDesignMd(
      buildDesignModel({
        ...structuredClone(FIXTURE),
        settings: designSettingsSchema.parse({ ...baseSettings, focus: "visual-tokens" }),
      }),
      { enrichmentUnavailable: true },
    );
    expect(tokensOnly).not.toContain("## Component Specifications");
    expect(validateDesignMd(tokensOnly)).toEqual([]);

    const componentsOnly = renderDesignMd(
      buildDesignModel({
        ...structuredClone(FIXTURE),
        settings: designSettingsSchema.parse({ ...baseSettings, focus: "components" }),
      }),
      { enrichmentUnavailable: true },
    );
    expect(componentsOnly).toContain("## Component Specifications");
    expect(componentsOnly).not.toContain("### Colors & Semantic Roles");
    expect(validateDesignMd(componentsOnly)).toEqual([]);
  });

  it("states AI enrichment status honestly", () => {
    const unavailable = renderDesignMd(model, {
      enrichmentUnavailable: true,
      enrichmentDetail: "AI enrichment is not configured.",
    });
    expect(unavailable).toMatch(/AI synthesis unavailable/i);
    expect(unavailable).toContain("AI enrichment is not configured.");
    const applied = renderDesignMd(model, {
      enrichmentUnavailable: false,
      identityNarrative: "A measured narrative.",
    });
    expect(applied).toMatch(/AI synthesis applied/i);
    expect(applied).toContain("## Visual Identity");
    expect(applied).toContain("A measured narrative.");
    expect(validateDesignMd(unavailable)).toEqual([]);
    expect(validateDesignMd(applied)).toEqual([]);
  });

  it("renders multi-capture documents with scoped overrides and no selectors", () => {
    const combined = buildDesignModel({
      ...multiCapture(),
      settings: designSettingsSchema.parse({
        viewport: "both",
        theme: "light",
        depth: "standard",
        focus: "complete",
        codeReference: "both",
      }),
    });
    const combinedMarkdown = renderDesignMd(combined, { enrichmentUnavailable: true });
    expect(validateDesignMd(combinedMarkdown)).toEqual([]);
    expect(combinedMarkdown).not.toMatch(/nth-child\(|html\s*>|\[capture \d/);
    expect(combinedMarkdown).toContain("Responsive Differences");
    expect(combinedMarkdown).toContain("This document combines 2 captures.");
    expect(combinedMarkdown).toContain("@media");
    expect(
      inspectorFromEvidence(
        {
          ...multiCapture(),
          settings: combined.settings,
        },
        combinedMarkdown,
      )?.verification,
    ).toBe("observed");
  });

  it("omits empty sections and documents missing evidence", () => {
    const sparse = buildDesignModel({
      ...structuredClone(FIXTURE),
      elements: [
        {
          selector: "html:nth-child(1) > body:nth-child(1)",
          role: "canvas",
          text: "",
          width: 1440,
          height: 900,
          properties: {},
        },
      ],
      fonts: [],
      limitations: ["Sparse fixture capture."],
    });
    const sparseMarkdown = renderDesignMd(sparse, { enrichmentUnavailable: true });
    expect(validateDesignMd(sparseMarkdown)).toEqual([]);
    expect(sparseMarkdown).toContain("Sparse fixture capture.");
    expect(sparseMarkdown).not.toContain("### Colors & Semantic Roles");
    expect(sparseMarkdown).not.toContain("## Component Specifications");
  });
});

describe("document validation", () => {
  it("flags section order drift, unbalanced fences and missing status/version", () => {
    const broken = [
      "# Broken",
      "",
      "## Do's & Don'ts",
      "- rule",
      "",
      "## Overview & Capture Confidence",
      "```css",
      ":root { --x: #fff; }",
    ].join("\n");
    const codes = validateDesignMd(broken).map((issue) => issue.code);
    expect(codes).toContain("section-order");
    expect(codes).toContain("code-fence");
    expect(codes).toContain("missing-analysis-status");
    expect(codes).toContain("missing-version");
    expect(validateDesignMd("").map((issue) => issue.code)).toContain("empty");
  });

  it("flags duplicate custom properties in the same block", () => {
    const duplicate = renderDesignMd(model, { enrichmentUnavailable: true }).replace(
      ":root {",
      ":root {\n  --color-duplicate: #fff;\n  --color-duplicate: #000;",
    );
    expect(validateDesignMd(duplicate).some((issue) => issue.code === "duplicate-token")).toBe(
      true,
    );
  });
});
