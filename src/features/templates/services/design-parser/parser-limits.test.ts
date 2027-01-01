import { describe, expect, it } from "vitest";
import { createParseBudget, isWithinBudget } from "./constants";
import { parseMarkdownAst } from "./markdown-ast";
import { parseTemplateDesignMarkdown } from "./parse-design-md";
import { MarkdownInputError, validateMarkdownInput } from "./validate-input";

const enc = (value: string) => new TextEncoder().encode(value);
const parse = (md: string) => parseTemplateDesignMarkdown(enc(md));

describe("parser resource limits", () => {
  it("rejects documents exceeding the maximum line count", () => {
    const tooManyLines = Array.from({ length: 30_005 }, () => "x").join("\n");
    expect(() => validateMarkdownInput({ body: enc(tooManyLines) })).toThrow(MarkdownInputError);
    try {
      validateMarkdownInput({ body: enc(tooManyLines) });
    } catch (error) {
      expect((error as MarkdownInputError).code).toBe("TOO_MANY_LINES");
    }
  });

  it("caps AST nesting depth and AST node count without crashing", () => {
    const deep = `${"> ".repeat(40)}Nested deep text\n`;
    const deepAst = parseMarkdownAst(deep);
    expect(deepAst.maxDepth).toBeGreaterThanOrEqual(32);
    expect(deepAst.warnings.some((w) => /nesting depth/i.test(w))).toBe(true);

    // 9k short paragraphs with inline code yield >36k AST nodes while staying fast and <1 MB.
    const manyNodes = Array.from({ length: 9_000 }, (_, i) => `p${i} \`c\``).join("\n\n");
    const boundedAst = parseMarkdownAst(manyNodes);
    expect(boundedAst.warnings.some((w) => /node budget/i.test(w))).toBe(true);
  });

  it("enforces wall-clock processing budget in AST extraction", () => {
    const expired = createParseBudget(-1);
    expect(isWithinBudget(expired)).toBe(false);
    const ast = parseMarkdownAst("# Title\n\nParagraph", expired);
    expect(ast.warnings.some((w) => /time budget/i.test(w))).toBe(true);
    expect(ast.sections).toHaveLength(0);
  });

  it("skips oversized CSS blocks and deeply nested JSON token blocks", () => {
    const hugeCss = `# CSS Limit\n\n\`\`\`css\n:root {\n${"  --a: #000;\n".repeat(9_000)}}\n\`\`\`\n`;
    const cssResult = parse(hugeCss);
    expect(cssResult.data.parsing.warnings.some((w) => /exceeded size limit/i.test(w))).toBe(true);

    const open = '{"a":'.repeat(16);
    const close = "}".repeat(16);
    const deepJson = `# Deep JSON\n\n\`\`\`json\n${open}{"$value":"#111"}${close}\n\`\`\`\n`;
    const jsonResult = parse(deepJson);
    expect(jsonResult.data.parsing.warnings.some((w) => /maximum nesting depth/i.test(w))).toBe(
      true,
    );
  });
});

describe("cross-source reference resolution and generalized extraction", () => {
  it("resolves var() references across CSS custom properties, non-custom rules, and Markdown tables", () => {
    const md = `# Cross Source

## Tokens

\`\`\`css
:root {
  --brand-base: #0ea5e9;
  --space-lg: 24px;
}
.panel {
  color: var(--brand-base);
  padding: var(--space-lg);
}
\`\`\`

## Colors

| Token | Value | Role |
| --- | --- | --- |
| --btn-bg | var(--brand-base) | Primary button fill |
`;
    const { data } = parse(md);
    const panelColor = data.tokenDefinitions?.css.find(
      (d) => d.selector === ".panel" && d.name === "color",
    );
    expect(panelColor?.resolvedValue).toBe("#0ea5e9");
    expect(panelColor?.resolutionStatus).toBe("resolved");
    // Redundant consumer `color: var(--brand-base)` should not pollute palette entries.
    expect(
      data.colors?.entries.some(
        (c) => c.name === ".panel color" && c.authoredValue.includes("var("),
      ),
    ).toBe(false);
    // Markdown table color token resolves against CSS :root definition.
    const btnBg = data.colors?.entries.find((c) => c.tokenName === "--btn-bg");
    expect(btnBg?.resolvedValue).toBe("#0ea5e9");
    expect(btnBg?.normalizedValue).toBe("#0ea5e9");
  });

  it("extracts bullet foundations, CSS typography scale, and component CSS states", () => {
    const md = `# Alt Formats

## Spacing

- space-sm: 8px — tight gap
- button-pad: 10px 16px — button inset

## Border Radius

- card-radius: 12px — panel corners

## Surfaces

- canvas: #fafafa — page backdrop

## Layout

- Reading column: max-width 68ch
- Homepage example: two-column hero grid

## Typography

\`\`\`css
:root {
  --font-display: "Plus Jakarta Sans", sans-serif;
  --text-display: 2.5rem;
  --leading-display: 1.1;
}
h2 {
  font-family: Inter, sans-serif;
  font-size: 1.5rem;
  line-height: 1.3;
  font-weight: 600;
}
\`\`\`

## Components

### Card Button

\`\`\`css
.card-btn {
  padding: 8px 14px;
  border-radius: 6px;
  background-color: #1d4ed8;
}
.card-btn:hover {
  background-color: #1e40af;
}
.card-btn:disabled {
  opacity: 0.5;
}
\`\`\`
`;
    const { data } = parse(md);
    expect(
      data.spacing?.scale.some((s) => s.name === "space-sm" && s.authoredValue === "8px"),
    ).toBe(true);
    expect(data.spacing?.componentProperties?.some((s) => s.name === "button-pad")).toBe(true);
    expect(
      data.shapes?.radii.some((r) => r.name === "card-radius" && r.authoredValue === "12px"),
    ).toBe(true);
    expect(
      data.surfaces?.surfaces.some((s) => s.role === "canvas" && s.authoredValue === "#fafafa"),
    ).toBe(true);
    expect(data.layout?.find((l) => /reading column/i.test(l.name))?.scope).toBe("reusable");
    expect(data.layout?.find((l) => /homepage example/i.test(l.name))?.scope).toBe("example");
    expect(data.typography?.scale.some((t) => t.name === "h2" && t.fontSize === "1.5rem")).toBe(
      true,
    );
    expect(
      data.typography?.scale.some((t) => t.name === "display" && t.fontSize === "2.5rem"),
    ).toBe(true);
    const btn = data.components?.find((c) => c.name === "Card Button");
    expect(btn?.spacing?.padding).toBe("8px 14px");
    expect(btn?.radius?.["border-radius"]).toBe("6px");
    expect(btn?.states?.some((s) => s.state === "hover")).toBe(true);
    expect(btn?.states?.some((s) => s.state === "disabled")).toBe(true);
  });
});

describe("comprehensive conflict detection", () => {
  it("flags typography, spacing, radius, shadow, and duplicate base component conflicts without flagging variants", () => {
    const md = `# Conflicts All Kinds

## Typography

| Style | Size | Weight |
| --- | --- | --- |
| Body | 16px | 400 |
| Body | 18px | 400 |

## Spacing

| Token | Value |
| --- | --- |
| md | 16px |
| md | 20px |

## Border Radius

| Context | Radius |
| --- | --- |
| Card | 8px |
| Card | 12px |

## Elevation

| Name | Shadow |
| --- | --- |
| raised | 0 2px 4px rgba(0,0,0,0.1) |
| raised | 0 8px 16px rgba(0,0,0,0.2) |

## Components

### Action

| Property | Value |
| --- | --- |
| padding | 10px 16px |

#### Primary

| Property | Value |
| --- | --- |
| background-color | #1d4ed8 |

#### Secondary

| Property | Value |
| --- | --- |
| background-color | #e2e8f0 |

### Action

| Property | Value |
| --- | --- |
| padding | 12px 20px |
`;
    const { data } = parse(md);
    const kinds = new Set(data.parsing.conflicts.map((c) => c.kind));
    expect(kinds.has("typography")).toBe(true);
    expect(kinds.has("spacing")).toBe(true);
    expect(kinds.has("radius")).toBe(true);
    expect(kinds.has("shadow")).toBe(true);
    expect(kinds.has("component_property")).toBe(true);
    // Variant overrides (`Primary` vs `Secondary`) must NOT appear as conflicts.
    expect(data.parsing.conflicts.some((c) => c.key.includes("background-color"))).toBe(false);
  });
});
