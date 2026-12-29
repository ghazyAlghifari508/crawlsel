import type { Page } from "playwright";
import type {
  DesignEvidenceLimits,
  ValidatedVisualEvidence,
} from "~/features/scrape/types/design-evidence";
import { parseVisualEvidence } from "~/features/scrape/types/design-evidence";
import { normalizeColor } from "~/features/scrape/utils/design/color-parse";
import { ExtractionError } from "~/lib/errors";

interface RawEvidence {
  viewport: { width: number; height: number };
  elements: ValidatedVisualEvidence["elements"];
  fonts: ValidatedVisualEvidence["fonts"];
  limitations: string[];
  truncated: boolean;
}

type CollectedFont = ValidatedVisualEvidence["fonts"][number];

/**
 * Runs inside the rendered page. Kept self-contained because Playwright
 * serializes the function source; it must not close over module scope.
 *
 * This is the audited visual evidence sampler: it skips hidden/inert elements,
 * samples a bounded set of visible elements, and reads only computed values
 * that the design model can trace back to the rendered interface.
 */
function collectEvidenceInPage(limits: DesignEvidenceLimits): RawEvidence {
  const properties = [
    "background-color",
    "background-image",
    "color",
    "border-top-color",
    "border-top-width",
    "border-top-style",
    "font-family",
    "font-size",
    "font-weight",
    "line-height",
    "letter-spacing",
    "font-style",
    "text-transform",
    "padding",
    "margin",
    "gap",
    "border-radius",
    "box-shadow",
    "max-width",
    "display",
    "grid-template-columns",
    "flex-direction",
    "justify-content",
    "align-items",
    "text-align",
    "opacity",
    "backdrop-filter",
    "text-shadow",
    "object-fit",
    "aspect-ratio",
    "fill",
    "stroke",
    "stroke-width",
    "transition-property",
    "transition-duration",
    "transition-timing-function",
    "animation-name",
    "animation-duration",
    "animation-timing-function",
    "transform",
  ];

  const candidates: Element[] = [];
  const idCounts = new Map<string, number>();
  if (document.documentElement) candidates.push(document.documentElement);

  let scanned = 0;
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT);
  while (walker.nextNode() && scanned < limits.scanElements) {
    scanned += 1;
    const node = walker.currentNode;
    if (node instanceof Element) {
      candidates.push(node);
      if (node.id) idCounts.set(node.id, (idCounts.get(node.id) ?? 0) + 1);
    }
  }

  // Semantic elements are sampled first so the bounded element budget keeps
  // the structures readers care about even on very large documents.
  const roleOf = (element: Element): string => {
    const tag = element.tagName.toLowerCase();
    if (
      element.matches(
        "button, [role='button'], a[class*='button'], a[class*='btn'], a[class*='cta']",
      )
    )
      return "cta";
    if (element.matches("input, textarea")) return "input";
    if (element.matches("select, [role='combobox']")) return "select";
    if (element.matches("dialog, [role='dialog']")) return "dialog";
    if (element.matches("table, [role='table'], [role='grid']")) return "table";
    if (element.matches("[role='tab']")) return "tab";
    if (element.matches("[role='tooltip']")) return "tooltip";
    if (element.matches("[data-slot='card'], article.card, [role='group'].card")) return "card";
    if (element.matches("[data-slot='badge']")) return "badge";
    if (element.matches("[role='status']")) return "status";
    if (element.matches("svg") && !element.parentElement?.closest("svg")) return "svg";
    if (tag === "img") return "img";
    if (tag === "a") return element.closest("nav") ? "nav" : "a";
    if (/^h[1-6]$/.test(tag)) return tag;
    if (tag === "body" || tag === "html") return "canvas";
    if (tag === "p") return "body";
    if (element.matches("header, main, section, article, footer, nav, aside")) return tag;
    return "element";
  };
  // Reserve early sampling opportunities for each semantic class; repeated
  // links or paragraphs must not exhaust the budget before inputs and media.
  const groups = new Map<string, Element[]>();
  for (const candidate of candidates) {
    const role = roleOf(candidate);
    const group = groups.get(role) ?? [];
    group.push(candidate);
    groups.set(role, group);
  }
  groups
    .get("canvas")
    ?.sort(
      (left, right) =>
        Number(right.tagName.toLowerCase() === "body") -
        Number(left.tagName.toLowerCase() === "body"),
    );
  const semantic = [...groups].filter(([role]) => role !== "element").map(([, group]) => group);
  const ordered: Element[] = [];
  const largestGroup = Math.max(0, ...semantic.map((group) => group.length));
  for (let index = 0; index < largestGroup; index++)
    for (const group of semantic) {
      const candidate = group[index];
      if (candidate) ordered.push(candidate);
    }
  ordered.push(...(groups.get("element") ?? []));

  const elements: ValidatedVisualEvidence["elements"] = [];
  for (const element of ordered) {
    if (elements.length >= limits.elements) break;
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    if (
      !rect.width ||
      !rect.height ||
      style.visibility !== "visible" ||
      style.display === "none" ||
      Number(style.opacity) === 0 ||
      element.closest("[hidden], [inert], [aria-hidden='true']")
    )
      continue;
    let ancestor = element.parentElement;
    let hidden = false;
    while (ancestor) {
      const parentStyle = getComputedStyle(ancestor);
      if (Number(parentStyle.opacity) === 0 || parentStyle.visibility !== "visible") {
        hidden = true;
        break;
      }
      ancestor = ancestor.parentElement;
    }
    if (hidden) continue;

    const role = roleOf(element);

    const values: Record<string, string> = {};
    for (const property of properties) {
      values[property] = style.getPropertyValue(property).trim().slice(0, limits.valueChars);
    }

    // Only colour-valued custom properties are evidence (they name a painted
    // colour); the Node side keeps those matching this element's paint.
    const variables: Record<string, string> = {};
    let variableCount = 0;
    for (let index = 0; index < style.length && variableCount < limits.variables; index += 1) {
      const property = style.item(index);
      if (!/^--[\w-]+$/.test(property)) continue;
      const value = style.getPropertyValue(property).trim().slice(0, limits.valueChars);
      if (!/^(?:#|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(|[a-z]+$)/i.test(value)) continue;
      variables[property] = value;
      variableCount += 1;
    }

    const path: string[] = [];
    let current: Element | null = element;
    while (current && path.join(" > ").length < limits.selectorChars - 100) {
      const siblings = current.parentElement
        ? Array.from(current.parentElement.children)
        : [current];
      path.unshift(`${current.tagName.toLowerCase()}:nth-child(${siblings.indexOf(current) + 1})`);
      current = current.parentElement;
    }

    const elementId = element.getAttribute("id");
    const directText = Array.from(element.childNodes)
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent ?? "")
      .join("")
      .replace(/\s+/g, " ")
      .slice(0, 120);
    let text: string;
    if (element instanceof HTMLElement) {
      // biome-ignore lint/performance/useDomNodeTextContent: innerText reflects rendered text and excludes script/hidden descendants.
      const rendered = element.innerText ?? "";
      text = rendered.replace(/\s+/g, " ").slice(0, 120);
    } else {
      text = (element.textContent ?? "").replace(/\s+/g, " ").slice(0, 120);
    }

    elements.push({
      selector: path.join(" > "),
      role,
      text,
      directText,
      ...((role === "input" || role === "select") &&
      elementId &&
      elementId.length <= limits.valueChars &&
      scanned < limits.scanElements &&
      idCounts.get(elementId) === 1
        ? { elementId }
        : {}),
      width: rect.width,
      height: rect.height,
      properties: values,
      variables,
    });
  }

  const fonts: CollectedFont[] = [];
  for (const font of document.fonts) {
    if (fonts.length >= limits.fonts) break;
    const status: CollectedFont["status"] =
      font.status === "loaded" || font.status === "loading" || font.status === "error"
        ? font.status
        : "unloaded";
    fonts.push({ family: font.family, weight: font.weight, status });
  }

  const limitations = [
    "Only selected viewport sizes are measured; intermediate widths and interaction states are not verified.",
    "Computed font-family is a stack; selected glyph font is not verified.",
    "Pseudo-elements, third-party overlays and glyph-level font selection are not verified.",
    "Motion properties describe computed declarations; playback, interaction states and visual asset style are not established.",
    ...(scanned >= limits.scanElements || elements.length >= limits.elements
      ? [
          "Only the sampled portion of the DOM was measured; content beyond the sampling limit may contain styles this document does not describe.",
        ]
      : []),
  ];

  return {
    viewport: { width: window.innerWidth, height: window.innerHeight },
    elements,
    fonts,
    limitations,
    truncated: scanned >= limits.scanElements || elements.length >= limits.elements,
  };
}

export interface CollectedEvidence {
  visualEvidence: ValidatedVisualEvidence;
  truncated: boolean;
}

const PAINT_PROPERTIES = ["background-color", "color", "border-top-color"];

// Drops custom properties that no painted colour of the element resolves to.
// Keeping every variable on every element repeated the same values hundreds of
// times and made up most of the persisted evidence.
function keepPaintVariables(element: RawEvidence["elements"][number]): void {
  if (!element.variables) return;
  const painted = new Set<string>();
  for (const property of PAINT_PROPERTIES) {
    const color = normalizeColor(element.properties[property] ?? "");
    if (color && !color.isNoOp) painted.add(color.key);
  }
  const kept = Object.entries(element.variables).filter(([, value]) => {
    const color = normalizeColor(value);
    return color !== null && painted.has(color.key);
  });
  if (kept.length) element.variables = Object.fromEntries(kept);
  else delete element.variables;
}

/**
 * Collects validated computed-style evidence from the current rendered page.
 * The raw browser data passes the strict visual-evidence schema before it can
 * leave the capture boundary.
 */
export async function collectVisualEvidence(
  page: Page,
  limits: DesignEvidenceLimits,
  colorScheme: "auto" | "light" | "dark" = "auto",
): Promise<CollectedEvidence> {
  const raw = await page.evaluate(collectEvidenceInPage, limits);
  for (const element of raw.elements) keepPaintVariables(element);
  const parsed = parseVisualEvidence({
    version: 1,
    sourceUrl: page.url(),
    capturedAt: new Date().toISOString(),
    viewport: raw.viewport,
    colorScheme,
    elements: raw.elements,
    fonts: raw.fonts,
    limitations: raw.limitations,
  });
  if (!parsed) {
    throw new ExtractionError(
      "CAPTURE_FAILED",
      "Computed-style evidence did not match the validated contract.",
    );
  }
  return { visualEvidence: parsed, truncated: raw.truncated };
}
