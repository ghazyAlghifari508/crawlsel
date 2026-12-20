import type { Page } from "playwright";
import type { DesignEvidenceLimits } from "~/features/scrape/types/design-evidence";
import {
  parseVisualEvidence,
  type ValidatedVisualEvidence,
} from "~/features/scrape/types/design-evidence";
import { ExtractionError } from "~/lib/errors";

interface RawEvidence {
  elements: ValidatedVisualEvidence["elements"];
  fonts: ValidatedVisualEvidence["fonts"];
  limitations: string[];
  truncated: boolean;
}

/**
 * Runs inside the page. Kept self-contained because Playwright serializes the
 * function source; it must not close over module scope.
 */
function collectEvidenceInPage(limits: DesignEvidenceLimits): RawEvidence {
  const properties = [
    "display",
    "position",
    "color",
    "background-color",
    "background-image",
    "font-family",
    "font-size",
    "font-weight",
    "line-height",
    "letter-spacing",
    "text-transform",
    "border-radius",
    "border-color",
    "border-width",
    "box-shadow",
    "padding",
    "margin",
    "gap",
    "max-width",
    "opacity",
    "flex-direction",
    "grid-template-columns",
    "justify-content",
    "align-items",
  ] as const;
  const maxValue = 2_000;

  const clip = (value: string | null | undefined, max: number): string =>
    (value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

  const selectorFor = (element: Element): string => {
    const parts: string[] = [];
    let current: Element | null = element;
    let depth = 0;
    while (current && current !== document.documentElement && depth < 6) {
      const tag = current.tagName.toLowerCase();
      if (current.id) {
        parts.unshift(`${tag}#${CSS.escape(current.id)}`);
        break;
      }
      const parent: Element | null = current.parentElement;
      const siblings = parent
        ? Array.from(parent.children).filter((child) => child.tagName === current?.tagName)
        : [];
      const index = siblings.indexOf(current) + 1;
      parts.unshift(siblings.length > 1 ? `${tag}:nth-of-type(${index})` : tag);
      current = parent;
      depth += 1;
    }
    return parts.join(" > ").slice(0, 4_000);
  };

  const roleFor = (element: Element): string => {
    const explicit = element.getAttribute("role");
    if (explicit) return explicit.slice(0, 40);
    const tag = element.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) return "heading";
    if (tag === "button") return "button";
    if (tag === "a") return "link";
    if (tag === "img") return "image";
    if (tag === "nav") return "navigation";
    if (tag === "header") return "banner";
    if (tag === "footer") return "contentinfo";
    if (tag === "main") return "main";
    if (tag === "section") return "region";
    if (tag === "input" || tag === "select" || tag === "textarea") return "input";
    if (tag === "ul" || tag === "ol") return "list";
    if (tag === "li") return "listitem";
    if (tag === "form") return "form";
    return tag;
  };

  const all = Array.from(document.body ? document.body.querySelectorAll("*") : []);
  const scanned = all.slice(0, limits.scanElements);
  const candidates: Array<{ element: Element; rect: DOMRect; area: number }> = [];
  for (const element of scanned) {
    if (
      element.tagName === "SCRIPT" ||
      element.tagName === "STYLE" ||
      element.tagName === "NOSCRIPT"
    ) {
      continue;
    }
    const rect = element.getBoundingClientRect();
    const area = Math.round(rect.width) * Math.round(rect.height);
    if (rect.width < 1 || rect.height < 1 || area < 16) continue;
    candidates.push({ element, rect, area });
  }
  candidates.sort((a, b) => b.area - a.area);
  const selected = candidates.slice(0, limits.elements);

  const elements = selected.map(({ element, rect }) => {
    const style = window.getComputedStyle(element);
    const collected: Record<string, string> = {};
    for (const property of properties) {
      const value = clip(style.getPropertyValue(property), maxValue);
      if (value) collected[property] = value;
    }
    const variables: Record<string, string> = {};
    let variableCount = 0;
    for (let index = 0; index < style.length && variableCount < limits.variables; index += 1) {
      const name = style.item(index);
      if (!name.startsWith("--")) continue;
      const value = clip(style.getPropertyValue(name), maxValue);
      if (value) {
        variables[name] = value;
        variableCount += 1;
      }
    }
    const elementId = element.getAttribute("id");
    const directText = Array.from(element.childNodes)
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent ?? "")
      .join(" ")
      .trim();
    return {
      selector: selectorFor(element),
      role: roleFor(element),
      text: clip(element.textContent, 120),
      ...(directText ? { directText: clip(directText, 120) } : {}),
      ...(elementId ? { elementId: clip(elementId, maxValue) } : {}),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      properties: collected,
      ...(Object.keys(variables).length > 0 ? { variables } : {}),
    };
  });

  const fontSet = new Set<string>();
  const fonts: RawEvidence["fonts"] = [];
  for (const font of Array.from(document.fonts ?? [])) {
    if (fonts.length >= limits.fonts) break;
    const key = `${font.family}|${font.weight}|${font.status}`;
    if (fontSet.has(key)) continue;
    fontSet.add(key);
    fonts.push({
      family: clip(font.family, 500),
      weight: clip(font.weight, 100),
      status: (font.status === "loaded" || font.status === "loading" || font.status === "error"
        ? font.status
        : "unloaded") as "loaded" | "loading" | "error" | "unloaded",
    });
  }

  const limitations: string[] = [];
  if (all.length > limits.scanElements) {
    limitations.push(`Only the first ${limits.scanElements} elements were scanned.`);
  }
  if (candidates.length > limits.elements) {
    limitations.push(`Visual evidence was limited to ${limits.elements} elements.`);
  }
  if (document.querySelectorAll("iframe").length > 0) {
    limitations.push("Content inside iframes is not included in computed-style evidence.");
  }
  const shadowHosts = Array.from(document.querySelectorAll("*")).filter(
    (element) => element.shadowRoot,
  );
  if (shadowHosts.length > 0) {
    limitations.push("Shadow DOM content is not included in computed-style evidence.");
  }
  return {
    elements,
    fonts,
    limitations,
    truncated: candidates.length > limits.elements || all.length > limits.scanElements,
  };
}

export interface CollectedEvidence {
  evidence: ValidatedVisualEvidence["elements"];
  fonts: ValidatedVisualEvidence["fonts"];
  limitations: string[];
  truncated: boolean;
}

export async function collectVisualEvidence(
  page: Page,
  limits: DesignEvidenceLimits,
): Promise<CollectedEvidence> {
  const raw = await page.evaluate(collectEvidenceInPage, limits);
  const parsed = parseVisualEvidence({
    version: 1,
    sourceUrl: page.url(),
    capturedAt: new Date().toISOString(),
    viewport: {
      width: await page.evaluate(() => window.innerWidth),
      height: await page.evaluate(() => window.innerHeight),
    },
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
  return {
    evidence: parsed.elements,
    fonts: parsed.fonts,
    limitations: parsed.limitations,
    truncated: raw.truncated,
  };
}
