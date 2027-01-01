import type { TemplateDesignDataV2 } from "~/features/templates/types/design-data-v2";
import type { SourceAssociation } from "~/features/templates/types/design-review";
import { addWarning, isPromptInjectionLine, truncate, uniqueId } from "./constants";
import type { ParsedCssDeclaration } from "./css-tokens";
import type { FrontmatterHints } from "./markdown-ast";
import type { ResolvedTokenResult } from "./resolve-references";
import type { ClassifiedSection } from "./section-classifier";
import { cleanCellValue, findColumn } from "./table-utils";

type Guideline = NonNullable<TemplateDesignDataV2["guidelines"]>[number];
type MotionToken = NonNullable<TemplateDesignDataV2["motion"]>["tokens"][number];
type Breakpoint = NonNullable<TemplateDesignDataV2["responsive"]>["breakpoints"][number];
type RespGuidance = NonNullable<TemplateDesignDataV2["responsive"]>["guidance"];
type ImplEntry = NonNullable<TemplateDesignDataV2["implementationGuidance"]>[number];

function classifyGuidelineKind(text: string, sectionTitle: string): Guideline["kind"] {
  const lower = text.toLowerCase();
  const titleLower = sectionTitle.toLowerCase();
  if (/^(?:don'?t|do\s+not|never|avoid)\b/.test(lower)) return "dont";
  if (/^do\s*:/.test(lower)) return "do";
  if (
    /\b(?:wcag|contrast|aria|keyboard|screen[- ]?reader|a11y|accessibility|reduced[- ]motion)\b/.test(
      `${lower} ${titleLower}`,
    )
  ) {
    return "accessibility";
  }
  if (/^(?:do|always|prefer|ensure)\b/.test(lower)) return "do";
  if (/\bprinciple/.test(titleLower)) return "principle";
  if (/\bmust not|constraint|limit|forbid|require/.test(`${lower} ${titleLower}`))
    return "constraint";
  return "note";
}

function classifyImplCategory(title: string): ImplEntry["category"] {
  const lower = title.toLowerCase();
  if (/\bai\s*agent|agent\b/.test(lower)) return "agent";
  if (/\btailwind\b/.test(lower)) return "tailwind";
  if (/\bcss\b/.test(lower)) return "css";
  if (/\btoken/.test(lower)) return "tokens";
  if (/\bcomponent/.test(lower)) return "component";
  if (/\bdesign[- ]to[- ]code|handoff/.test(lower)) return "design-to-code";
  if (/\bframework[- ]neutral/.test(lower)) return "framework-neutral";
  return "general";
}

function classifyResponsiveCategory(text: string): NonNullable<RespGuidance>[number]["category"] {
  const lower = text.toLowerCase();
  if (/\bnav|menu|header|sidebar\b/.test(lower)) return "navigation";
  if (/\bgrid|column\b/.test(lower)) return "grid";
  if (/\bcontainer|max-width\b/.test(lower)) return "container";
  if (/\bfont|typograph|text|heading\b/.test(lower)) return "typography";
  if (/\bspac|padding|gap|margin\b/.test(lower)) return "spacing";
  if (/\bcomponent|card|button\b/.test(lower)) return "component";
  return "general";
}

export function extractGuidance(input: {
  sections: readonly ClassifiedSection[];
  frontmatter: FrontmatterHints | null;
  cssDeclarations: readonly ParsedCssDeclaration[];
  cssResolutions: ReadonlyMap<number, ResolvedTokenResult>;
  sourceAssociations: SourceAssociation[];
  warnings: string[];
}): Pick<
  TemplateDesignDataV2,
  "overview" | "motion" | "responsive" | "artDirection" | "guidelines" | "implementationGuidance"
> {
  let overview: TemplateDesignDataV2["overview"] | undefined;
  const principles: string[] = [];
  const motionTokens: MotionToken[] = [];
  const motionGuidance: string[] = [];
  const breakpoints: Breakpoint[] = [];
  const respGuidance: NonNullable<RespGuidance> = [];
  const iconography: NonNullable<TemplateDesignDataV2["artDirection"]>["iconography"] = [];
  const imagery: NonNullable<TemplateDesignDataV2["artDirection"]>["imagery"] = [];
  const decorative: string[] = [];
  const guidelines: Guideline[] = [];
  const implementationGuidance: ImplEntry[] = [];
  const motionIds = new Set<string>();

  const ensureOverview = () => {
    if (!overview) overview = {};
    return overview;
  };

  if (input.frontmatter?.title) {
    ensureOverview().name = truncate(input.frontmatter.title, 120);
  }
  if (input.frontmatter?.description) {
    ensureOverview().summary = truncate(input.frontmatter.description, 4_000);
  }

  for (const { section, categories } of input.sections) {
    // Check for prompt injection lines anywhere in untrusted document prose.
    for (const p of section.paragraphs) {
      if (isPromptInjectionLine(p.text)) {
        addWarning(
          input.warnings,
          `Prompt-injection-like instruction at line ${p.line} was treated strictly as document text.`,
        );
      }
    }

    if (categories.includes("overview")) {
      if (section.level === 1 && section.title && !ensureOverview().name) {
        ensureOverview().name = truncate(
          section.title.replace(/\s*[-—–]\s*style reference$/i, ""),
          120,
        );
      }
      const quote = section.blockquotes[0]?.text;
      if (quote && !ensureOverview().summary) {
        ensureOverview().summary = truncate(quote, 4_000);
      }
      const prose = section.paragraphs
        .map((p) => p.text)
        .join(" ")
        .trim();
      if (prose) {
        if (/philosophy/i.test(section.normalizedTitle) && !ensureOverview().philosophy) {
          ensureOverview().philosophy = truncate(prose, 4_000);
        } else if (
          /identity|direction|atmosphere|mood/i.test(section.normalizedTitle) &&
          !ensureOverview().visualIdentity
        ) {
          ensureOverview().visualIdentity = truncate(prose, 4_000);
        } else if (!ensureOverview().summary) {
          ensureOverview().summary = truncate(prose, 4_000);
        }
        const appearance = prose.match(
          /\b(light|dark|mixed)\s+(?:theme|mode|appearance|interface|canvas)\b/i,
        );
        if (appearance?.[1] && !ensureOverview().appearance) {
          const val = appearance[1].toLowerCase();
          if (val === "light" || val === "dark" || val === "mixed") {
            ensureOverview().appearance = val;
          }
        }
      }
      if (/principle/i.test(section.normalizedTitle)) {
        for (const list of section.lists) {
          for (const item of list.items) {
            if (principles.length < 20 && item.text) principles.push(truncate(item.text, 4_000));
          }
        }
      }
    }

    if (categories.includes("motion")) {
      for (const table of section.tables) {
        const compIdx = findColumn(table.headers, /component|name|token|role/);
        const valIdx = findColumn(table.headers, /motion|value|styling|duration|easing/);
        for (const row of table.rows) {
          const name =
            compIdx >= 0 ? cleanCellValue(row.cells[compIdx]) : cleanCellValue(row.cells[0]);
          const val =
            valIdx >= 0 ? cleanCellValue(row.cells[valIdx]) : cleanCellValue(row.cells[1]);
          if (!val || motionTokens.length >= 80) continue;
          const id = uniqueId("motion", name || val, motionIds);
          motionTokens.push({
            id,
            name: truncate(name || val, 120),
            kind: /easing|curve|cubic/i.test(val)
              ? "easing"
              : /duration|\d+m?s\b/i.test(val)
                ? "duration"
                : /animation/i.test(name)
                  ? "animation"
                  : "transition",
            authoredValue: truncate(val, 1_000),
            isRecommendation: true,
          });
        }
      }
      for (const p of section.paragraphs) {
        if (motionGuidance.length < 40) motionGuidance.push(truncate(p.text, 4_000));
      }
      for (const list of section.lists) {
        for (const item of list.items) {
          if (motionGuidance.length < 40) motionGuidance.push(truncate(item.text, 4_000));
        }
      }
    }

    if (categories.includes("responsive")) {
      for (const table of section.tables) {
        const header = table.headers.join(" ").toLowerCase();
        const nameIdx = findColumn(table.headers, /name|breakpoint|token|component/);
        const valIdx = findColumn(table.headers, /value|width|min|max|behavior|change/);
        if (/\bbreakpoint|viewport|width\b/.test(header) && valIdx >= 0) {
          for (const row of table.rows) {
            const name =
              nameIdx >= 0 ? cleanCellValue(row.cells[nameIdx]) : cleanCellValue(row.cells[0]);
            const val = cleanCellValue(row.cells[valIdx]);
            if (name && val && breakpoints.length < 40) {
              breakpoints.push({ name: truncate(name, 120), authoredValue: truncate(val, 1_000) });
            }
          }
        } else {
          for (const row of table.rows) {
            const summary = row.cells.filter(Boolean).join(" — ");
            if (summary && respGuidance.length < 60) {
              respGuidance.push({
                category: classifyResponsiveCategory(summary),
                text: truncate(summary, 4_000),
                isRecommendation: true,
              });
            }
          }
        }
      }
      for (const item of [
        ...section.paragraphs.map((p) => p.text),
        ...section.lists.flatMap((l) => l.items.map((i) => i.text)),
      ]) {
        if (respGuidance.length < 60) {
          respGuidance.push({
            category: classifyResponsiveCategory(item),
            text: truncate(item, 4_000),
            isRecommendation: true,
          });
        }
      }
    }

    if (categories.includes("iconography")) {
      for (const p of section.paragraphs) {
        if (iconography.length < 40)
          iconography.push({ aspect: "Style", description: truncate(p.text, 4_000) });
      }
      for (const list of section.lists) {
        for (const item of list.items) {
          if (iconography.length < 40)
            iconography.push({ aspect: "Rule", description: truncate(item.text, 4_000) });
        }
      }
      for (const table of section.tables) {
        for (const row of table.rows) {
          if (iconography.length < 40) {
            iconography.push({
              aspect: truncate(cleanCellValue(row.cells[0]) || "Icon", 120),
              description: truncate(
                row.cells.slice(1).filter(Boolean).join(" — ") || row.cells[0] || "",
                4_000,
              ),
            });
          }
        }
      }
    }

    if (categories.includes("imagery")) {
      for (const p of section.paragraphs) {
        if (imagery.length < 40)
          imagery.push({ aspect: "Art direction", description: truncate(p.text, 4_000) });
      }
      for (const list of section.lists) {
        for (const item of list.items) {
          if (/decorat/i.test(item.text) && decorative.length < 40)
            decorative.push(truncate(item.text, 4_000));
          else if (imagery.length < 40)
            imagery.push({ aspect: "Media", description: truncate(item.text, 4_000) });
        }
      }
      for (const table of section.tables) {
        for (const row of table.rows) {
          if (imagery.length < 40) {
            imagery.push({
              aspect: truncate(cleanCellValue(row.cells[0]) || "Media", 120),
              description: truncate(
                row.cells.slice(1).filter(Boolean).join(" — ") || row.cells[0] || "",
                4_000,
              ),
            });
          }
        }
      }
    }

    if (categories.includes("guidelines")) {
      for (const list of section.lists) {
        for (const item of list.items) {
          if (guidelines.length >= 200 || !item.text) continue;
          const kind = classifyGuidelineKind(item.text, section.title);
          const cleaned = item.text.replace(/^(?:do|don'?t|do\s+not)\s*:\s*/i, "").trim();
          guidelines.push({
            kind,
            text: truncate(cleaned || item.text, 4_000),
            ...(section.title ? { context: truncate(section.title, 120) } : {}),
          });
        }
      }
    }

    if (categories.includes("implementation") && implementationGuidance.length < 40) {
      const summary = [
        ...section.paragraphs.map((p) => p.text),
        ...section.lists.flatMap((l) => l.items.map((i) => i.text)),
      ]
        .join(" ")
        .trim();
      const examples = section.codeBlocks.slice(0, 20).map((b) => ({
        language: b.lang,
        code: b.value.slice(0, 32_000),
      }));
      if (summary || examples.length > 0) {
        implementationGuidance.push({
          ...(section.title ? { title: truncate(section.title, 120) } : {}),
          category: classifyImplCategory(section.title),
          ...(summary ? { summary: truncate(summary, 4_000) } : {}),
          ...(examples.length > 0 ? { examples } : {}),
        });
      }
    }
  }

  // CSS motion tokens & Tailwind breakpoints.
  input.cssDeclarations.forEach((decl, index) => {
    const resolved = input.cssResolutions.get(index)?.resolvedValue;
    if (decl.category === "motion" && motionTokens.length < 80) {
      const id = uniqueId("motion", decl.name, motionIds);
      motionTokens.push({
        id,
        name: decl.name,
        kind: /ease|timing/i.test(decl.name)
          ? "easing"
          : /duration/i.test(decl.name)
            ? "duration"
            : /animation/i.test(decl.name)
              ? "animation"
              : "transition",
        property: decl.isCustomProperty ? undefined : decl.name,
        authoredValue: decl.authoredValue,
        ...(resolved && resolved !== decl.authoredValue ? { resolvedValue: resolved } : {}),
        isRecommendation: false,
      });
    }
    if (/^--breakpoint-/.test(decl.name) && breakpoints.length < 40) {
      breakpoints.push({
        name: decl.name.replace(/^--breakpoint-/, ""),
        authoredValue: resolved ?? decl.authoredValue,
      });
    }
  });

  if (principles.length > 0) ensureOverview().principles = principles;
  if (overview && input.sourceAssociations.length < 1_000) {
    input.sourceAssociations.push({ entityKind: "overview", entityId: "overview" });
  }

  return {
    ...(overview && Object.keys(overview).length > 0 ? { overview } : {}),
    ...(motionTokens.length > 0 || motionGuidance.length > 0
      ? {
          motion: {
            tokens: motionTokens,
            ...(motionGuidance.length > 0 ? { guidance: motionGuidance } : {}),
          },
        }
      : {}),
    ...(breakpoints.length > 0 || respGuidance.length > 0
      ? {
          responsive: {
            breakpoints,
            ...(respGuidance.length > 0 ? { guidance: respGuidance } : {}),
          },
        }
      : {}),
    ...(iconography.length > 0 || imagery.length > 0 || decorative.length > 0
      ? { artDirection: { iconography, imagery, ...(decorative.length > 0 ? { decorative } : {}) } }
      : {}),
    ...(guidelines.length > 0 ? { guidelines } : {}),
    ...(implementationGuidance.length > 0 ? { implementationGuidance } : {}),
  };
}
