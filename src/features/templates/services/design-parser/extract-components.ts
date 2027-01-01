import type { TemplateDesignDataV2 } from "~/features/templates/types/design-data-v2";
import type { SourceAssociation } from "~/features/templates/types/design-review";
import { truncate, uniqueId } from "./constants";
import { applyComponentCssExamples } from "./extract-component-css";
import type { ClassifiedSection } from "./section-classifier";
import { cleanCellValue, findColumn } from "./table-utils";

type ComponentSpec = NonNullable<TemplateDesignDataV2["components"]>[number];
type AnatomyPart = NonNullable<ComponentSpec["anatomy"]>[number];
type VariantSpec = NonNullable<ComponentSpec["variants"]>[number];

const CONTAINER_HEADING_RE =
  /^(?:components?|ui\s*patterns?|component\s*specifications?|elements?)$/i;
const SUB_META_HEADING_RE =
  /^(?:variants?|states?|sizes?|anatomy|usage|examples?|properties|tokens?)$/i;

function classifyAnatomyRole(name: string): AnatomyPart["role"] {
  const lower = name.toLowerCase();
  if (/\b(?:root|container|wrapper|surface|frame)\b/.test(lower)) return "container";
  if (/\b(?:leading)\b/.test(lower)) return "leading-content";
  if (/\b(?:trailing)\b/.test(lower)) return "trailing-content";
  if (/\b(?:icon|glyph|svg)\b/.test(lower)) return "icon";
  if (/\b(?:media|image|img|avatar|thumbnail|photo)\b/.test(lower)) return "media";
  if (/\b(?:heading|title)\b/.test(lower)) return "heading";
  if (/\b(?:label|caption|text)\b/.test(lower) && !/supporting|secondary|helper/.test(lower)) {
    return "label";
  }
  if (/\b(?:supporting|helper|subtitle|description|meta)\b/.test(lower)) return "supporting-text";
  if (/\b(?:separator|divider)\b/.test(lower)) return "separator";
  if (/\b(?:nested|inner|inset)\b/.test(lower)) return "nested-surface";
  if (/\b(?:control|input|button|action|toggle)\b/.test(lower)) return "control";
  return "container";
}

function classifyVariantKind(name: string): VariantSpec["kind"] {
  const lower = name.toLowerCase();
  if (/\b(?:base|default|standard)\b/.test(lower)) return "base";
  if (/\b(?:small|sm|medium|md|large|lg|xl|xs|compact|dense|size)\b/.test(lower)) return "size";
  if (
    /\b(?:hover|focus|active|disabled|loading|selected|checked|error|invalid|expanded|state)\b/.test(
      lower,
    )
  ) {
    return "state";
  }
  if (/\b(?:dark|light|mobile|desktop|sidebar|inline|header|footer|context)\b/.test(lower)) {
    return "context";
  }
  return "variant";
}

function parseStyleBag(text: string): Record<string, string> {
  const bag: Record<string, string> = {};
  for (const piece of text.split(/;\s*/)) {
    const match = piece.match(/^\s*([a-z][a-z0-9-]*)\s*:\s*(.+?)\s*$/i);
    if (!match?.[1] || !match[2]) continue;
    const key = match[1].toLowerCase();
    if (key === "visual proportions") continue;
    bag[truncate(key, 120)] = truncate(match[2], 1_000);
  }
  return bag;
}

function assignPropertyBuckets(comp: ComponentSpec, props: Record<string, string>): void {
  const put = (
    bucket:
      | "containerProperties"
      | "internalLayout"
      | "dimensions"
      | "typography"
      | "colors"
      | "spacing"
      | "borders"
      | "radius"
      | "shadows"
      | "iconTreatment"
      | "mediaTreatment",
    k: string,
    v: string,
  ) => {
    const existing = comp[bucket] ?? {};
    if (Object.keys(existing).length < 40) {
      existing[k] = v;
      comp[bucket] = existing;
    }
  };
  for (const [k, v] of Object.entries(props)) {
    if (/^(?:display|flex|grid|align|justify|position|overflow)/.test(k))
      put("internalLayout", k, v);
    else if (/^(?:(?:min-|max-)?(?:width|height)|aspect-ratio)/.test(k)) put("dimensions", k, v);
    else if (/^(?:font|line-height|letter-spacing|text-transform|typography)/.test(k))
      put("typography", k, v);
    else if (/(?:color|background)/.test(k)) put("colors", k, v);
    else if (/^(?:padding|margin|gap|row-gap|column-gap)/.test(k)) put("spacing", k, v);
    else if (/radius|shape/.test(k)) put("radius", k, v);
    else if (/^border/.test(k)) put("borders", k, v);
    else if (/shadow|elevation/.test(k)) put("shadows", k, v);
    else if (/^(?:fill|stroke)/.test(k)) put("iconTreatment", k, v);
    else if (/^object-/.test(k)) put("mediaTreatment", k, v);
    else put("containerProperties", k, v);
  }
}

export function extractComponents(input: {
  sections: readonly ClassifiedSection[];
  sourceAssociations: SourceAssociation[];
}): TemplateDesignDataV2["components"] | undefined {
  const components: ComponentSpec[] = [];
  const usedIds = new Set<string>();
  const bySectionId = new Map<string, ComponentSpec>();

  for (const { section, categories } of input.sections) {
    if (!categories.includes("components")) continue;
    // Skip top-level umbrella "Components" heading; its child headings become components.
    if (CONTAINER_HEADING_RE.test(section.normalizedTitle) && section.level <= 2) continue;

    // Attach variant/state/anatomy subsections to their parent component when possible.
    const parentComponent = section.parentId ? bySectionId.get(section.parentId) : undefined;
    if (
      parentComponent &&
      (SUB_META_HEADING_RE.test(section.normalizedTitle) || section.level >= 4)
    ) {
      const variantKind = classifyVariantKind(section.title);
      const props: Record<string, string> = {};
      for (const table of section.tables) {
        const header = table.headers.join(" ").toLowerCase();
        if (/\bpart\b/.test(header) && /\binside\b|\bparent\b/.test(header)) {
          const partIds = new Map<string, string>();
          const anatomy = parentComponent.anatomy ?? [];
          for (const row of table.rows) {
            const pName = cleanCellValue(row.cells[0]);
            const inside = cleanCellValue(row.cells[1]);
            const styling = cleanCellValue(row.cells[2]);
            if (!pName) continue;
            const pid = `${parentComponent.id}-p-${anatomy.length + 1}`;
            partIds.set(pName.toLowerCase(), pid);
            const parentId =
              inside && inside !== "—" ? partIds.get(inside.toLowerCase()) : undefined;
            const parsedBag = parseStyleBag(styling);
            anatomy.push({
              id: pid,
              role: classifyAnatomyRole(pName),
              name: truncate(pName, 120),
              ...(parentId ? { parent: parentId } : {}),
              ...(Object.keys(parsedBag).length > 0 ? { properties: parsedBag } : {}),
            });
          }
          if (anatomy.length > 0) parentComponent.anatomy = anatomy.slice(0, 40);
        } else {
          for (const row of table.rows) {
            const k = cleanCellValue(row.cells[0]);
            const v = cleanCellValue(row.cells[1]);
            if (k && v && k.length <= 120) props[k.toLowerCase()] = truncate(v, 1_000);
          }
        }
      }
      if (/^states?$/i.test(section.normalizedTitle)) {
        const states = parentComponent.states ?? [];
        for (const table of section.tables) {
          for (const row of table.rows) {
            const st = cleanCellValue(row.cells[0]);
            const stProps = parseStyleBag(cleanCellValue(row.cells[1] ?? row.cells[2]));
            if (st && states.length < 20) {
              states.push({
                state: truncate(st, 120),
                ...(Object.keys(stProps).length > 0 ? { properties: stProps } : {}),
              });
            }
          }
        }
        if (states.length > 0) parentComponent.states = states;
      } else {
        const variants = parentComponent.variants ?? [];
        const desc = section.paragraphs
          .map((p) => p.text)
          .join(" ")
          .trim();
        if (variants.length < 30 && (desc || Object.keys(props).length > 0 || section.title)) {
          variants.push({
            name: truncate(section.title, 120),
            kind: variantKind,
            ...(desc ? { description: truncate(desc, 4_000) } : {}),
            ...(Object.keys(props).length > 0 ? { overrides: props } : {}),
          });
          parentComponent.variants = variants;
        }
      }
      for (const block of section.codeBlocks) {
        const examples = parentComponent.examples ?? [];
        if (examples.length < 12) {
          examples.push({
            language: block.lang,
            code: block.value.slice(0, 32_000),
            label: truncate(section.title, 120),
          });
          parentComponent.examples = examples;
        }
      }
      bySectionId.set(section.id, parentComponent);
      continue;
    }

    if (components.length >= 120) break;
    const id = uniqueId("comp", section.title, usedIds);
    const description = section.paragraphs[0]?.text;
    const comp: ComponentSpec = {
      id,
      name: truncate(section.title || "Component", 120),
      ...(description ? { description: truncate(description, 4_000) } : {}),
    };

    const anatomy: AnatomyPart[] = [];
    const states: NonNullable<ComponentSpec["states"]> = [];
    const variants: VariantSpec[] = [];
    const usageGuidance: string[] = [];

    for (const table of section.tables) {
      const header = table.headers.join(" ").toLowerCase();
      if (/\bpart\b/.test(header) && /\binside\b|\bparent\b/.test(header)) {
        const partIds = new Map<string, string>();
        for (const row of table.rows) {
          const pName = cleanCellValue(row.cells[0]);
          const inside = cleanCellValue(row.cells[1]);
          const styling = cleanCellValue(row.cells[2]);
          if (!pName) continue;
          const pid = `${id}-p-${anatomy.length + 1}`;
          partIds.set(pName.toLowerCase(), pid);
          const parentId = inside && inside !== "—" ? partIds.get(inside.toLowerCase()) : undefined;
          const bag = parseStyleBag(styling);
          if (anatomy.length === 0 && Object.keys(bag).length > 0) {
            assignPropertyBuckets(comp, bag);
          }
          anatomy.push({
            id: pid,
            role: classifyAnatomyRole(pName),
            name: truncate(pName, 120),
            ...(parentId ? { parent: parentId } : {}),
            ...(Object.keys(bag).length > 0 ? { properties: bag } : {}),
          });
        }
      } else if (/\binteraction\b|\bstate\b/.test(header) && /\bchange|style/.test(header)) {
        for (const row of table.rows) {
          const stateName = cleanCellValue(row.cells[1]) || cleanCellValue(row.cells[0]);
          const bag = parseStyleBag(cleanCellValue(row.cells[2]) || cleanCellValue(row.cells[1]));
          if (stateName && states.length < 20) {
            states.push({
              state: truncate(stateName, 120),
              ...(Object.keys(bag).length > 0 ? { properties: bag } : {}),
            });
          }
        }
      } else {
        const propIdx = findColumn(table.headers, /property|token|attribute|part/);
        const valIdx = findColumn(table.headers, /value|spec|style|default/);
        const bag: Record<string, string> = {};
        for (const row of table.rows) {
          const k =
            propIdx >= 0 ? cleanCellValue(row.cells[propIdx]) : cleanCellValue(row.cells[0]);
          const v = valIdx >= 0 ? cleanCellValue(row.cells[valIdx]) : cleanCellValue(row.cells[1]);
          if (k && v && k.length <= 120) bag[k.toLowerCase()] = truncate(v, 1_000);
        }
        if (Object.keys(bag).length > 0) assignPropertyBuckets(comp, bag);
      }
    }

    for (const list of section.lists) {
      for (const item of list.items) {
        if (/^(?:variant|size|state)\s*:/i.test(item.text)) {
          const [rawName, rawDesc] = item.text.split(/:\s*/, 2);
          if (rawName && variants.length < 30) {
            variants.push({
              name: truncate(rawName.replace(/^(?:variant|size|state)\s*:\s*/i, ""), 120),
              kind: classifyVariantKind(rawName),
              ...(rawDesc ? { description: truncate(rawDesc, 4_000) } : {}),
            });
          }
        } else if (usageGuidance.length < 30 && item.text) {
          usageGuidance.push(truncate(item.text, 4_000));
        }
      }
    }

    applyComponentCssExamples({
      codeBlocks: section.codeBlocks,
      heading: section.title,
      assignBuckets: assignPropertyBuckets,
      comp,
      states,
    });

    const examples = section.codeBlocks.slice(0, 12).map((block) => ({
      language: block.lang,
      code: block.value.slice(0, 32_000),
    }));

    if (anatomy.length > 0) comp.anatomy = anatomy.slice(0, 40);
    if (variants.length > 0) comp.variants = variants;
    if (states.length > 0) comp.states = states;
    if (usageGuidance.length > 0) comp.usageGuidance = usageGuidance;
    if (examples.length > 0) comp.examples = examples;

    components.push(comp);
    bySectionId.set(section.id, comp);
    if (input.sourceAssociations.length < 1_000) {
      input.sourceAssociations.push({
        entityKind: "component",
        entityId: id,
        heading: section.title || undefined,
        section: section.id,
        line: section.line,
        originalName: truncate(section.title, 200),
      });
    }
  }

  return components.length > 0 ? components : undefined;
}
