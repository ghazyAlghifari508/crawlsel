import { normalizeColor } from "~/features/scrape/utils/design/color-parse";
import type { DocumentSection } from "./markdown-ast";

export type SectionCategory =
  | "overview"
  | "colors"
  | "typography"
  | "spacing"
  | "shapes"
  | "surfaces"
  | "layout"
  | "components"
  | "iconography"
  | "imagery"
  | "motion"
  | "responsive"
  | "guidelines"
  | "implementation"
  | "tokens"
  | "unclassified";

export interface ClassifiedSection {
  section: DocumentSection;
  categories: SectionCategory[];
}

const HEADING_RULES: readonly { category: SectionCategory; pattern: RegExp }[] = [
  {
    category: "overview",
    pattern:
      /\b(?:overview|visual identity|visual direction|design philosophy|philosophy|atmosphere|mood|aesthetic|personality|introduction|summary|about|brand direction|principles?)\b/,
  },
  {
    category: "colors",
    pattern:
      /\b(?:colou?rs?|palettes?|chromatic|swatches|ink|accents?|semantic colou?rs?|theming)\b/,
  },
  {
    category: "typography",
    pattern:
      /\b(?:typography|type\s*scale|typefaces?|fonts?|font families|text styles?|headings?|lettering|hierarchy)\b/,
  },
  {
    category: "spacing",
    pattern: /\b(?:spacing|density|rhythm|scale|margins?|paddings?|gaps?|intervals?)\b/,
  },
  {
    category: "shapes",
    pattern:
      /\b(?:shapes?|border[- ]?radius|radii|corners?|rounding|geometry|borders?|strokes?|outlines?)\b/,
  },
  {
    category: "surfaces",
    pattern: /\b(?:surfaces?|elevation|shadows?|depth|layering|layers|overlays?|canvas)\b/,
  },
  {
    category: "layout",
    pattern:
      /\b(?:layout|grid|columns?|containers?|structure|alignment|page rhythm|navigation arrangement)\b/,
  },
  {
    category: "components",
    pattern:
      /\b(?:components?|ui patterns?|element specs?|widgets?|controls?|buttons?|cards?|inputs?|forms?|badges?|modals?|dialogs?|tabs?|tables?|menus?|dropdowns?|tooltips?|navigation|navbars?|headers?|footers?|sidebars?|variants?|anatomy)\b/,
  },
  {
    category: "iconography",
    pattern: /\b(?:iconography|icons?|glyphs?|pictograms?|symbols?)\b/,
  },
  {
    category: "imagery",
    pattern:
      /\b(?:imagery|art direction|photography|photos?|illustrations?|media|visual assets?|cropping|graphics?|decorative)\b/,
  },
  {
    category: "motion",
    pattern:
      /\b(?:motion|animation|animations?|transitions?|easing|timing|micro-?interactions?|interactions?)\b/,
  },
  {
    category: "responsive",
    pattern:
      /\b(?:responsive|breakpoints?|adaptive|viewports?|mobile|tablet|desktop|media queries)\b/,
  },
  {
    category: "guidelines",
    pattern:
      /\b(?:guidelines?|do'?s?\s*(?:&|and)\s*don'?ts?|rules|best practices|accessibility|a11y|constraints?|usage rules|principles?)\b/,
  },
  {
    category: "implementation",
    pattern:
      /\b(?:implementation|ai agent|agent guide|developer guide|design[- ]to[- ]code|integration|framework|handoff|code guide|usage instructions)\b/,
  },
  {
    category: "tokens",
    pattern:
      /\b(?:tokens?|css custom properties|css variables|variables|@theme|tailwind|design tokens|json tokens|stylesheet)\b/,
  },
];

function inferFromContent(section: DocumentSection): SectionCategory[] {
  const found = new Set<SectionCategory>();

  for (const table of section.tables) {
    const header = table.headers.join(" ").toLowerCase();
    if (/\b(?:hex|rgb|hsl|oklch|colou?r|swatch|palette)\b/.test(header)) found.add("colors");
    if (
      /\b(?:font|typeface|line[- ]?height|letter[- ]?spacing|weight|font[- ]?size)\b/.test(header)
    ) {
      found.add("typography");
    }
    if (/\b(?:padding|margin|gap|spacing|space)\b/.test(header)) found.add("spacing");
    if (/\b(?:radius|radii|corner|border)\b/.test(header)) found.add("shapes");
    if (/\b(?:shadow|elevation|surface|backdrop)\b/.test(header)) found.add("surfaces");
    if (/\b(?:breakpoint|viewport|mobile|desktop)\b/.test(header)) found.add("responsive");
    if (/\b(?:duration|easing|transition|animation)\b/.test(header)) found.add("motion");
    if (/\b(?:part|inside|anatomy|variant|state)\b/.test(header)) found.add("components");

    // Inspect a bounded sample of table cells for modern color values.
    let colorCells = 0;
    for (const row of table.rows.slice(0, 12)) {
      for (const cell of row.cells.slice(0, 6)) {
        if (/^(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?|oklab|oklch|lab|lch|color)\()/i.test(cell.trim())) {
          if (normalizeColor(cell.trim())) colorCells += 1;
        }
      }
    }
    if (colorCells >= 2) found.add("colors");
  }

  for (const block of section.codeBlocks) {
    if (["css", "scss", "postcss", "tailwindcss"].includes(block.lang)) {
      if (/@theme\b|--[a-z0-9-]+\s*:/i.test(block.value)) found.add("tokens");
    }
    if (block.lang === "json" && /"\$value"\s*:/.test(block.value)) {
      found.add("tokens");
    }
  }

  let doDontCount = 0;
  for (const list of section.lists) {
    for (const item of list.items.slice(0, 20)) {
      if (/^(?:do|don't|dont|do\s+not|avoid|never|always|prefer)\b/i.test(item.text)) {
        doDontCount += 1;
      }
    }
  }
  if (doDontCount >= 2) found.add("guidelines");

  return [...found];
}

/**
 * Classifies Markdown sections using normalized headings, ancestor context, and
 * structural content cues. Unrecognized sections remain `unclassified`.
 */
export function classifySections(sections: readonly DocumentSection[]): ClassifiedSection[] {
  const byId = new Map<string, SectionCategory[]>();

  return sections.map((section) => {
    const categories = new Set<SectionCategory>();

    if (section.level === 0) {
      categories.add("overview");
    } else if (section.level === 1 && !section.normalizedTitle.includes("token")) {
      categories.add("overview");
    }

    for (const rule of HEADING_RULES) {
      if (rule.pattern.test(section.normalizedTitle)) {
        categories.add(rule.category);
      }
    }

    for (const inferred of inferFromContent(section)) {
      categories.add(inferred);
    }

    if (section.parentId) {
      const parentCats = byId.get(section.parentId) ?? [];
      if (parentCats.includes("components") && section.level >= 3) {
        categories.add("components");
      } else if (categories.size === 0 && section.level >= 3) {
        for (const cat of parentCats) {
          if (cat !== "unclassified") categories.add(cat);
        }
      }
    }

    const result: SectionCategory[] = categories.size > 0 ? [...categories] : ["unclassified"];
    byId.set(section.id, result);
    return { section, categories: result };
  });
}
