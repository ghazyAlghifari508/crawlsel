import { parse } from "css-tree";
import {
  designLanguageSchema,
  type ScopedDesignLanguage,
} from "~/features/scrape/types/design-language";
import type { DesignTokenModel } from "~/features/scrape/types/design-model";
import {
  buildDocumentTokenRegistries,
  designContextName,
  serializeImplementationTokens,
} from "./implementation-tokens";
import { codeFence } from "./md-markdown";
import type { DesignMdIssue } from "./md-validate";
import { componentSections } from "./public-components";
import { colorBlocks, foundationBlocks, typographyBlocks } from "./public-foundations";
import {
  isOperationalContent,
  label,
  publicProse,
  publicTable,
  section,
  uniqueBlocks,
} from "./public-markdown";

export const PUBLIC_DESIGN_DOCUMENT_VERSION = 3;

function identityBlocks(view: ScopedDesignLanguage): string[] {
  const narrative = uniqueBlocks([
    publicProse(view.interpretation?.essence),
    publicProse(view.interpretation?.overview),
    publicProse(view.interpretation?.identity),
  ]);
  if (narrative.length) return narrative;
  const canvas = view.paints.find((paint) => paint.roles.includes("canvas"));
  const action = view.paints.find((paint) => paint.roles.includes("action-fill"));
  const typography = view.typography.find((style) =>
    style.roles.some((role) => /^h[1-6]$/.test(role)),
  );
  const body = view.typography.find(
    (style) => style.roles.includes("p") || style.roles.includes("body"),
  );
  const characteristics = [
    canvas ? `Build the visual foundation around the ${canvas.value} canvas.` : "",
    action ? `Use ${action.value} for action emphasis within that palette.` : "",
    typography?.properties["font-size"] && body?.properties["font-size"]
      ? `Preserve the relationship between ${typography.properties["font-size"]} headings and ${body.properties["font-size"]} body text.`
      : "",
    view.spacingBaseUnit && view.spacingBaseUnit > 1
      ? `Group content around a ${view.spacingBaseUnit}px spatial rhythm.`
      : "",
  ];
  return [characteristics.filter(Boolean).join(" ")];
}

function designGuidelines(view: ScopedDesignLanguage): string[] {
  const rules: string[] = [];
  const action = view.aliases.some((alias) => alias.role === "action-fill");
  const actionLabel = view.aliases.some((alias) => alias.role === "action-label");
  if (action && actionLabel)
    rules.push(
      "Keep action fill and action label colors paired. Reserve their treatment for interactive controls and use the canvas and surface roles for surrounding content.",
    );
  const shaped = view.shapes.filter((shape) => shape.roles.length);
  if (new Set(shaped.map((shape) => shape.value)).size > 1)
    rules.push(
      `Preserve the distinct corner treatments for ${[...new Set(shaped.flatMap((shape) => shape.roles.map(label)))].join(", ")} when extending these families.`,
    );
  const gap = view.spacing.find((token) => token.property === "gap");
  const padding = view.spacing.find(
    (token) => token.property === "padding" && token.roles.includes("layout"),
  );
  if (gap && padding && gap.value !== padding.value)
    rules.push(
      `Use ${gap.value} for the related grouping intervals specified above and retain ${padding.value} for the layout padding. Keep container and internal spacing independent.`,
    );
  if (view.shadows.length === 0 && view.borders.length > 0)
    rules.push(
      "Extend the documented border treatments to comparable boundaries; preserve the existing surface colors and avoid adding a new depth hierarchy without a functional reason.",
    );
  return rules;
}

function guideBlocks(view: ScopedDesignLanguage): string[] {
  const families = view.components.map((family) => label(family.role)).join(", ");
  return [
    "Start with the target application's functional requirements and accessibility needs.",
    families
      ? `For faithful reproduction, preserve the documented construction of ${families}. Maintain their part relationships, proportions, type styles, boundaries and spacing.`
      : "",
    view.paints.length || view.typography.length
      ? "For adaptation, reuse the semantic colors and complete type styles. Choose the documented roles that match the target content and preserve their hierarchy."
      : "",
    families
      ? "For new components, start from the closest existing family and extend its internal spacing and surface treatment. Adapt composition to fit the target content and preserve keyboard access."
      : "",
    view.layouts.length
      ? "Use the layout constraints to structure unfamiliar pages; let content and available space determine the final arrangement."
      : "",
  ];
}

export function renderPublicDesignMd(model: DesignTokenModel): string {
  const language = designLanguageSchema.parse(model.language);
  const multiple = language.views.length > 1;
  const sections = new Map<string, { context: string; blocks: string[] }[]>();
  const add = (title: string, context: string, blocks: string[]) => {
    const clean = blocks.filter(Boolean);
    if (!clean.length) return;
    const entries = sections.get(title) ?? [];
    entries.push({ context, blocks: clean });
    sections.set(title, entries);
  };
  const registryDocument = buildDocumentTokenRegistries(language);
  language.views.forEach((view, index) => {
    const context = designContextName(view, index);
    const registry = registryDocument.views[index];
    if (!registry) return;
    add("Visual Identity", context, identityBlocks(view));
    add("Color System", context, colorBlocks(view, registry));
    add("Typography", context, typographyBlocks(view, registry));
    for (const [title, blocks] of Object.entries(foundationBlocks(view)))
      add(title, context, blocks);
    add("Component Specifications", context, componentSections(view, registry, multiple ? 4 : 3));
    add(
      "Design Guidelines",
      context,
      uniqueBlocks([
        ...designGuidelines(view),
        ...(view.interpretation?.principles ?? []).map(publicProse),
        ...(view.interpretation?.recommendations ?? []).map(publicProse),
        ...(view.interpretation?.componentPatterns ?? []).map((entry) =>
          publicProse(entry.description),
        ),
      ]).map((rule) => `- ${rule}`),
    );
    add(
      "AI Agent Implementation Guide",
      context,
      guideBlocks(view)
        .filter(Boolean)
        .map((rule) => `- ${rule}`),
    );
  });
  const allTokens = registryDocument.tokens;
  add("Responsive Design", "", [
    publicTable(
      ["Component", "Property", "Behavior at available widths"],
      language.responsive.map((change) => [
        label(change.role),
        change.property,
        change.values
          .map((entry) => {
            const view = language.views[entry.view - 1];
            return view ? `${designContextName(view, entry.view - 1)}: ${entry.value}` : "";
          })
          .filter(Boolean)
          .join(" → "),
      ]),
    ),
    language.responsive.length
      ? "Use these relationships to adapt regions between narrow and wide layouts. Choose breakpoints based on the target content."
      : "",
  ]);
  if (allTokens.length) {
    const format = model.settings?.codeReference ?? "both";
    add("Implementation Tokens", "", [
      multiple
        ? "Shared tokens apply across contexts. Context-suffixed tokens describe the specific viewport or appearance indicated."
        : "",
      format !== "tailwind-v4"
        ? section(
            "CSS custom properties",
            [codeFence("css", serializeImplementationTokens(allTokens, "css"))],
            3,
          )
        : "",
      format !== "css"
        ? section(
            "Tailwind CSS v4",
            [codeFence("css", serializeImplementationTokens(allTokens, "tailwind"))],
            3,
          )
        : "",
    ]);
  }

  const order = [
    "Visual Identity",
    "Color System",
    "Typography",
    "Spacing & Density",
    "Shapes & Borders",
    "Surfaces & Elevation",
    "Layout System",
    "Component Specifications",
    "Iconography",
    "Imagery & Art Direction",
    "Motion & Interaction",
    "Responsive Design",
    "Design Guidelines",
    "AI Agent Implementation Guide",
    "Implementation Tokens",
  ];
  const title = publicProse(model.title) || "Design";
  return `${[
    `# ${/style reference$/i.test(title) ? title : `${title} - Style Reference`}`,
    ...order.flatMap((name) => {
      const entries = sections.get(name);
      if (!entries) return [];
      const same =
        entries.length === language.views.length &&
        entries.every((entry) => entry.blocks.join("\n") === entries[0]?.blocks.join("\n"));
      const blocks = same
        ? (entries[0]?.blocks ?? []).map((block) =>
            name === "Component Specifications" && multiple
              ? block.replace(/^#{4,6} /gm, (heading) => heading.slice(1))
              : block,
          )
        : entries.map((entry) =>
            multiple && entry.context
              ? section(entry.context, entry.blocks, 3)
              : entry.blocks.join("\n\n"),
          );
      return [section(name, blocks)];
    }),
  ].join("\n\n")}\n`;
}

/** Validates the exact artifact. Design values and prose originate from distinct canonical fields. */
export function validatePublicDesignMd(
  markdown: string,
  model?: DesignTokenModel,
  language = model?.language,
): DesignMdIssue[] {
  const issues: DesignMdIssue[] = [];
  const fail = (code: string, detail: string) => issues.push({ code, detail });
  if (!/^# [^\n]+\n/.test(markdown)) fail("title", "Missing document title.");
  if (
    isOperationalContent(markdown) ||
    /<!--|^---\s*$|<\/?[a-z][^>]*>|\/\*|\b(?:javascript|data):/im.test(markdown)
  )
    fail("public-content", "Operational or unsafe content in the public artifact.");
  const blocks = [...markdown.matchAll(/^```css\n([\s\S]*?)^```$/gm)];
  if ((markdown.match(/^```/gm)?.length ?? 0) !== blocks.length * 2)
    fail("code-fence", "Unbalanced or unsupported fenced code.");
  const values = new Map<string, string>();
  const exports: Map<string, string>[] = [];
  for (const block of blocks) {
    try {
      parse(block[1] ?? "", {
        onParseError: (error) => {
          throw error;
        },
      });
    } catch {
      fail("invalid-css", "Invalid CSS stylesheet.");
    }
    const names = new Map<string, string>();
    for (const entry of (block[1] ?? "").matchAll(/^\s*(--[a-z0-9-]+): (.+);$/gm)) {
      const [, name, value] = entry;
      if (!name || !value) continue;
      if (names.has(name)) fail("duplicate-token", "Duplicate custom property.");
      if (values.has(name) && values.get(name) !== value)
        fail("contradiction", "Inconsistent token values.");
      names.set(name, value);
      values.set(name, value);
    }
    if (names.size) exports.push(names);
  }
  for (const match of markdown.matchAll(/var\((--[a-z0-9-]+)\)/g))
    if (!values.has(match[1] ?? "")) fail("unresolved-token", "Unresolved token reference.");
  const seen = new Set<string>();
  let previousLevel = 0;
  let columns = 0;
  const prose = markdown.replace(/^```css\n[\s\S]*?^```$/gm, "");
  for (const line of prose.split("\n")) {
    const heading = line.match(/^(#{1,6}) (.+)$/);
    if (heading) {
      const level = heading[1]?.length ?? 0;
      if (level > previousLevel + 1 || (level === 2 && seen.has(line)))
        fail("heading", "Invalid heading hierarchy.");
      if (level === 2) seen.add(line);
      previousLevel = level;
    }
    if (line.startsWith("|")) {
      const cells = (line.match(/(?<!\\)\|/g)?.length ?? 0) - 1;
      if (!columns) columns = cells;
      if (cells < 1 || !line.endsWith("|") || cells !== columns)
        fail("table-row", "Malformed table row.");
    } else columns = 0;
  }
  if (language) {
    const expected = buildDocumentTokenRegistries(language).tokens;
    for (const token of expected) {
      const value = token.reference ? `var(${token.reference})` : token.value;
      if (values.get(token.name) !== value)
        fail("canonical-token", "Missing or inconsistent canonical token.");
    }
    if (values.size !== expected.length || exports.some((sheet) => sheet.size !== expected.length))
      fail("canonical-token", "Unexpected or incomplete token definitions.");
  }
  if (model && markdown !== renderPublicDesignMd(model))
    fail("canonical-mismatch", "Document differs from canonical composition.");
  return issues;
}
