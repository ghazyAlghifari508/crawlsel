import { describe, expect, it } from "vitest";
import { buildFixtureModel } from "~/features/scrape/tests/design-fixture";
import { designLanguageSchema } from "~/features/scrape/types/design-language";
import { buildDocumentTokenRegistries } from "./implementation-tokens";
import { projectDesignLanguage } from "./language-tokens";
import { renderPublicDesignMd, validatePublicDesignMd } from "./public-document";

describe("canonical public design documents", () => {
  it("keeps matching semantic aliases and their primitive values identical across export surfaces", () => {
    const model = buildFixtureModel();
    const first = model.language?.views[0];
    if (!first) throw new Error("Missing model");
    const language = designLanguageSchema.parse({
      version: 1,
      views: [first, { ...first, viewport: { width: 390, height: 844 } }],
      responsive: [],
    });
    const combined = { ...model, language };
    const { tokens, views } = buildDocumentTokenRegistries(language);
    expect(views[0]?.tokens).toEqual(views[1]?.tokens);
    expect(tokens).toEqual(views[0]?.tokens);
    const md = renderPublicDesignMd(combined);
    expect(validatePublicDesignMd(md, combined)).toEqual([]);
    const projected = projectDesignLanguage(language, model.title);
    for (const color of projected?.colors ?? []) {
      const token = tokens.find((entry) => entry.name === color.token);
      expect(token?.value).toBe(color.value);
      expect(md).toContain(color.token);
    }
    expect(md).toBe(renderPublicDesignMd(combined));
  });

  it("renders the requested code format with valid aliases and rejects inconsistent or dirty artifacts", () => {
    const model = buildFixtureModel();
    const settings = model.settings;
    if (!settings) throw new Error("Expected settings");
    const css = { ...model, settings: { ...settings, codeReference: "css" as const } };
    const tailwind = { ...model, settings: { ...settings, codeReference: "tailwind-v4" as const } };
    const cssMd = renderPublicDesignMd(css);
    const tailwindMd = renderPublicDesignMd(tailwind);
    expect(cssMd).not.toContain("@theme");
    expect(tailwindMd).toContain("@theme static");
    expect(validatePublicDesignMd(cssMd, css)).toEqual([]);
    expect(validatePublicDesignMd(tailwindMd, tailwind)).toEqual([]);
    expect(
      validatePublicDesignMd(`${cssMd}\n<!-- Document model version 2 -->`, css).map(
        (issue) => issue.code,
      ),
    ).toContain("public-content");
    expect(
      validatePublicDesignMd(cssMd.replace(/(--color-[\w-]+): [^;]+;/, "$1: #123456;"), css).map(
        (issue) => issue.code,
      ),
    ).toContain("canonical-token");
    expect(
      validatePublicDesignMd(cssMd.replace(/var\(--color-[\w-]+\)/, "var(--color-missing)")).map(
        (issue) => issue.code,
      ),
    ).toContain("unresolved-token");
  });

  it("does not leak operational interpretation fields and preserves valid modern color and alpha", () => {
    const model = buildFixtureModel();
    const view = model.language?.views[0];
    if (!view) throw new Error("Missing model");
    const language = designLanguageSchema.parse({
      version: 1,
      views: [
        {
          ...view,
          paints: [
            ...view.paints,
            {
              id: "wide-test",
              value: "color(display-p3 1 0.2 0.1 / 0.6)",
              alpha: 0.6,
              roles: ["surface"],
            },
          ],
          aliases: [...view.aliases, { id: "wide-alias", role: "surface", paint: "wide-test" }],
          interpretation: {
            identity: "Capture confidence is low.",
            essence: "<!-- private provider diagnostics -->",
            principles: [],
            recommendations: [],
            componentPatterns: [],
          },
        },
      ],
      responsive: [],
    });
    const changed = { ...model, language };
    const md = renderPublicDesignMd(changed);
    expect(md).toContain("color(display-p3 1 0.2 0.1 / 0.6)");
    expect(md).not.toMatch(/Capture confidence|provider diagnostics|wide-test|wide-alias/);
    expect(validatePublicDesignMd(md, changed)).toEqual([]);
  });
  it("preserves meaningful motion and semantic shape without publishing browser-clamped radius numbers", () => {
    const model = buildFixtureModel();
    const view = model.language?.views[0];
    if (!view) throw new Error("Missing canonical view");
    const language = designLanguageSchema.parse({
      version: 1,
      views: [
        {
          ...view,
          shapes: [...view.shapes, { value: "3.35544e+07px", shape: "pill", roles: ["cta"] }],
          motion: [
            {
              role: "cta",
              declarations: {
                "transition-property": "background-color",
                "transition-duration": "120ms",
                "transition-timing-function": "ease-in-out",
              },
            },
          ],
        },
      ],
      responsive: [],
    });
    const result = { ...model, language };
    const md = renderPublicDesignMd(result);
    expect(md).toContain("Fully rounded by component proportions");
    expect(md).not.toContain("3.35544e+07px");
    expect(md).toContain("## Motion & Interaction");
    expect(md).toContain("120ms");
    expect(md).toContain("ease-in-out");
    expect(md).toContain("reduced-motion");
    expect(validatePublicDesignMd(md, result)).toEqual([]);
  });
});
