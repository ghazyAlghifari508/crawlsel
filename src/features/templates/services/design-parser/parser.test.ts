import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  FIXTURE_COMPOSITE_COMPONENTS,
  FIXTURE_CONFLICTING_DEFS,
  FIXTURE_CSS_TOKEN_ORIENTED,
  FIXTURE_MIXED_CODE,
  FIXTURE_MODERN_COLORS,
  FIXTURE_PARTIAL_INCOMPLETE,
  FIXTURE_PROSE_ORIENTED,
  FIXTURE_SEMANTIC_REFS,
  FIXTURE_TABLE_ORIENTED,
  FIXTURE_UNSAFE_MALFORMED,
} from "~/features/templates/tests/design-parser-fixtures";
import { parseTemplateDesignMarkdown } from "./parse-design-md";
import { MarkdownInputError, validateMarkdownInput } from "./validate-input";

const enc = (value: string) => new TextEncoder().encode(value);
const parse = (md: string) => parseTemplateDesignMarkdown(enc(md));

describe("input validation", () => {
  it("rejects empty, oversized, binary, invalid UTF-8, UTF-16 BOM, and non-markdown types", () => {
    const cases: Array<[{ body: Uint8Array; contentType?: string }, string]> = [
      [{ body: new Uint8Array() }, "EMPTY_DOCUMENT"],
      [{ body: enc("   \n\t  ") }, "EMPTY_DOCUMENT"],
      [{ body: enc("a".repeat(1_000_001)) }, "DOCUMENT_TOO_LARGE"],
      [{ body: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]) }, "BINARY_CONTENT"],
      [{ body: new Uint8Array([0x23, 0x20, 0x00, 0x61]) }, "BINARY_CONTENT"],
      [{ body: new Uint8Array([0xff, 0xfe, 0x61, 0x00]) }, "UNSUPPORTED_ENCODING"],
      [{ body: new Uint8Array([0xc3, 0x28]) }, "INVALID_UTF8"],
      [{ body: enc("# Hello"), contentType: "application/javascript" }, "UNSUPPORTED_CONTENT_TYPE"],
      [{ body: enc("# Hello"), contentType: "text/html" }, "UNSUPPORTED_CONTENT_TYPE"],
    ];

    for (const [input, code] of cases) {
      expect(() => validateMarkdownInput(input), code).toThrow(MarkdownInputError);
      try {
        validateMarkdownInput(input);
      } catch (error) {
        expect((error as MarkdownInputError).code).toBe(code);
      }
    }
  });

  it("computes stable sha256 and detects UTF-8 BOM without mutating bytes", () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...enc("# Title\nBody")]);
    const valid = validateMarkdownInput({ body: bom, contentType: "text/markdown; charset=utf-8" });
    expect(valid.hadBom).toBe(true);
    expect(valid.encoding).toBe("utf-8");
    expect(valid.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("generalized DESIGN.md parsing", () => {
  it("extracts tables, typography pairs, spacing scale vs component props, shapes, shadows, and guidelines", () => {
    const { data, validationState } = parse(FIXTURE_TABLE_ORIENTED);
    expect(validationState).toBe("valid");
    expect(data.overview?.name).toBe("Atlas Ledger — Design Guide");
    expect(data.colors?.entries.length).toBeGreaterThanOrEqual(5);
    expect(data.colors?.groups?.some((g) => g.key === "surface")).toBe(true);
    expect(data.typography?.fonts.map((f) => f.family)).toContain("Inter");
    expect(data.typography?.scale.find((s) => s.name === "Display")?.fontSize).toBe("2.25rem");
    expect(data.typography?.scale.find((s) => s.name === "Display")?.lineHeight).toBe("1.15");
    expect(data.spacing?.baseUnit).toBe("4px");
    expect(data.spacing?.componentProperties?.some((s) => s.name === "btn-pad")).toBe(true);
    expect(data.shapes?.radii.find((r) => r.authoredValue === "999px")?.shape).toBe("pill");
    expect(data.shapes?.borders).toHaveLength(1);
    expect(data.surfaces?.elevation[0]?.authoredValue).toContain("0 1px 2px");
    expect(data.surfaces?.elevation[0]?.authoredValue).toContain("0 8px 24px");
    expect(data.guidelines?.some((g) => g.kind === "do")).toBe(true);
    expect(data.guidelines?.some((g) => g.kind === "dont")).toBe(true);
    expect(data.guidelines?.some((g) => g.kind === "accessibility")).toBe(true);
  });

  it("extracts prose-oriented documents with different headings and example vs reusable layout", () => {
    const { data, validationState } = parse(FIXTURE_PROSE_ORIENTED);
    expect(validationState).toBe("valid");
    expect(data.overview?.appearance).toBe("light");
    expect(data.overview?.philosophy).toContain("generous margins");
    expect(data.overview?.principles?.length).toBe(2);
    expect(data.colors?.entries.map((c) => c.authoredValue)).toEqual(
      expect.arrayContaining(["#f6f1e7", "#22201d", "#9a3412"]),
    );
    expect(data.typography?.fonts.map((f) => f.family)).toEqual(
      expect.arrayContaining(["Newsreader", "Source Sans 3"]),
    );
    expect(data.layout?.find((l) => /homepage example/i.test(l.name))?.scope).toBe("example");
    expect(data.layout?.find((l) => /reading column/i.test(l.name))?.scope).toBe("reusable");
  });

  it("parses CSS custom properties, Tailwind @theme declarations, and scoped component rules", () => {
    const { data } = parse(FIXTURE_CSS_TOKEN_ORIENTED);
    const tailwindNames = data.tokenDefinitions?.tailwindTheme.map((t) => t.name) ?? [];
    expect(tailwindNames).toEqual(
      expect.arrayContaining(["--color-brand-accent", "--spacing-section", "--radius-pill"]),
    );
    const resolvedCanvas = data.tokenDefinitions?.css.find((t) => t.name === "--color-canvas");
    expect(resolvedCanvas?.authoredValue).toBe("var(--palette-slate-50)");
    expect(resolvedCanvas?.resolvedValue).toBe("#f9fafb");
    expect(resolvedCanvas?.resolutionStatus).toBe("resolved");
    expect(data.spacing?.componentProperties?.some((s) => s.componentScope === ".card-panel")).toBe(
      true,
    );
    expect(data.motion?.tokens.some((m) => m.name === "--duration-fast")).toBe(true);
    expect(data.responsive?.breakpoints.find((b) => b.name === "tablet")?.authoredValue).toBe(
      "768px",
    );
  });

  it("parses DTCG JSON tokens including composites while ignoring unrelated JSON payloads", () => {
    const { data } = parse(FIXTURE_MIXED_CODE);
    const jsonNames = data.tokenDefinitions?.json.map((t) => t.name) ?? [];
    expect(jsonNames).toContain("color.semantic.text");
    expect(jsonNames).toContain("color.semantic.panel");
    expect(jsonNames).toContain("type.heading");
    expect(jsonNames).toContain("elevation.soft");
    expect(jsonNames.some((n) => n.startsWith("user."))).toBe(false);
    expect(
      data.tokenDefinitions?.json.find((t) => t.name === "color.semantic.text")?.resolvedValue,
    ).toBe("#0f172a");
    expect(
      data.tokenDefinitions?.json.find((t) => t.name === "color.semantic.panel")?.resolvedValue,
    ).toBe("#ffffff");
    expect(data.typography?.scale.find((s) => s.name === "heading")?.fontSize).toBe("24px");
  });

  it("handles partial documents and avoids interpreting unrelated hex IDs as colors", () => {
    const { data, validationState } = parse(FIXTURE_PARTIAL_INCOMPLETE);
    expect(validationState).toBe("valid");
    expect(data.components).toBeUndefined();
    expect(data.motion).toBeUndefined();
    expect(data.colors?.entries.map((c) => c.authoredValue)).toEqual(["#fcfcfd", "#18181b"]);
    expect(data.colors?.entries.map((c) => c.authoredValue)).not.toContain("#123456");
    expect(data.colors?.entries.map((c) => c.authoredValue)).not.toContain("#abcdef");
  });

  it("preserves modern color formats, alpha, and wide-gamut previewLimited flags", () => {
    const { data } = parse(FIXTURE_MODERN_COLORS);
    const entries = data.colors?.entries ?? [];
    const p3 = entries.find((e) => e.authoredValue.includes("display-p3"));
    expect(p3?.inSrgbGamut).toBe(false);
    expect(p3?.previewLimited).toBe(true);
    expect(p3?.alpha).toBe(0.6);
    const rgbAlpha = entries.find((e) => e.authoredValue.startsWith("rgba("));
    expect(rgbAlpha?.hasAlpha).toBe(true);
    expect(rgbAlpha?.alpha).toBe(0.16);
    expect(entries.some((e) => e.authoredValue.startsWith("oklch("))).toBe(true);
    expect(entries.some((e) => e.authoredValue.startsWith("lab("))).toBe(true);
    expect(entries.some((e) => e.authoredValue.startsWith("lch("))).toBe(true);
    expect(entries.some((e) => e.authoredValue.startsWith("oklab("))).toBe(true);
    expect(entries.some((e) => e.authoredValue === "#00ff00")).toBe(false);
  });

  it("flags true conflicts while keeping distinct semantic roles sharing one color valid", () => {
    const { data, validationState } = parse(FIXTURE_CONFLICTING_DEFS);
    expect(validationState).toBe("partial");
    expect(data.colors?.entries.filter((c) => c.authoredValue === "#1e293b")).toHaveLength(3);
    expect(data.parsing.conflicts.some((c) => c.key === "--accent" && c.kind === "color")).toBe(
      true,
    );
    expect(
      data.parsing.conflicts.some((c) => c.key === ":root --space-unit" && c.kind === "css_token"),
    ).toBe(true);
  });

  it("resolves reference chains and detects missing, circular, and max-depth refs", () => {
    const { data, validationState } = parse(FIXTURE_SEMANTIC_REFS);
    expect(validationState).toBe("partial");
    const css = data.tokenDefinitions?.css ?? [];
    expect(css.find((t) => t.name === "--alias-c")?.resolvedValue).toBe("#10b981");
    expect(css.find((t) => t.name === "--missing-ref")?.resolutionStatus).toBe("missing");
    expect(data.parsing.unresolvedReferences.some((r) => r.tokenName === "--missing-ref")).toBe(
      true,
    );
    expect(data.parsing.circularReferences.length).toBeGreaterThanOrEqual(1);
    expect(css.find((t) => t.name === "--d14")?.resolutionStatus).toBe("max_depth");
  });

  it("extracts composite component anatomy, variants, sizes, states, guidance, and unclassified sections", () => {
    const { data } = parse(FIXTURE_COMPOSITE_COMPONENTS);
    const button = data.components?.find((c) => c.name === "Action Button");
    expect(button?.anatomy?.map((p) => p.role)).toEqual(
      expect.arrayContaining(["container", "leading-content", "label"]),
    );
    const iconPart = button?.anatomy?.find((p) => p.role === "leading-content");
    expect(iconPart?.parent).toBe(button?.anatomy?.[0]?.id);
    expect(button?.variants?.some((v) => v.kind === "size")).toBe(true);
    expect(button?.states?.some((s) => s.state === "hover")).toBe(true);
    expect(data.artDirection?.iconography.length).toBeGreaterThan(0);
    expect(data.artDirection?.imagery.length).toBeGreaterThan(0);
    expect(data.artDirection?.decorative?.length).toBe(1);
    expect(data.motion?.tokens.length).toBeGreaterThan(0);
    expect(data.responsive?.breakpoints.length).toBe(2);
    expect(data.implementationGuidance?.[0]?.category).toBe("agent");
    expect(data.parsing.coverage.unclassifiedSections).toContain("Unclassified Appendix");
  });

  it("neutralizes unsafe HTML, JS links, CSS expressions, @import, prompt injection, and prototype pollution", () => {
    const { data } = parse(FIXTURE_UNSAFE_MALFORMED);
    expect(data.source.hadFrontmatter).toBe(true);
    expect(data.source.hadHtmlNodes).toBe(true);
    expect(data.parsing.warnings.some((w) => /HTML/i.test(w))).toBe(true);
    expect(data.parsing.warnings.some((w) => /@import/i.test(w))).toBe(true);
    expect(data.parsing.warnings.some((w) => /Unsafe CSS/i.test(w))).toBe(true);
    expect(data.parsing.warnings.some((w) => /prototype pollution/i.test(w))).toBe(true);
    expect(data.parsing.warnings.some((w) => /Prompt-injection/i.test(w))).toBe(true);
    expect(Object.hasOwn(Object.prototype, "polluted")).toBe(false);
    expect(Object.hasOwn(data, "status")).toBe(false);
    expect(Object.hasOwn(data, "isAdmin")).toBe(false);
    const cssNames = data.tokenDefinitions?.css.map((t) => t.name) ?? [];
    expect(cssNames).not.toContain("--bad-expr");
    expect(cssNames).toContain("--safe-color");
  });

  it("produces deterministic output across repeated parses of identical bytes", () => {
    const now = () => new Date("2027-01-01T00:00:00.000Z");
    const first = parseTemplateDesignMarkdown(enc(FIXTURE_TABLE_ORIENTED), { now });
    const second = parseTemplateDesignMarkdown(enc(FIXTURE_TABLE_ORIENTED), { now });
    expect(first).toEqual(second);
  });

  it("parses all four FIX-13 Crawlsel-generated evaluation documents cleanly", () => {
    const dir = path.resolve(process.cwd(), "docs/evaluations/fix-13");
    for (const file of [
      "editorial.DESIGN.md",
      "dense.DESIGN.md",
      "marketing.DESIGN.md",
      "marketing-ai.DESIGN.md",
    ]) {
      const bytes = readFileSync(path.join(dir, file));
      const result = parseTemplateDesignMarkdown(bytes);
      expect(result.data.colors?.entries.length, file).toBeGreaterThan(0);
      expect(result.data.typography?.scale.length, file).toBeGreaterThan(0);
      expect(result.validationState, file).not.toBe("failed");
      expect(result.data.parsing.circularReferences, file).toEqual([]);
    }
  });
});
