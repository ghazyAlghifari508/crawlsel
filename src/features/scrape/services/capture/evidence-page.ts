import type {
  DesignEvidenceLimits,
  ValidatedVisualEvidence,
} from "~/features/scrape/types/design-evidence";

export interface RawEvidence {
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
export function collectEvidenceInPage({
  limits,
  properties,
}: {
  limits: DesignEvidenceLimits;
  properties: string[];
}): RawEvidence {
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
  const rolesByEvidence = {
    roleOf(element: Element): string {
      const tag = element.tagName.toLowerCase();
      if (element.matches("[role='tab']")) return "tab";
      if (
        element.matches(
          "[role='checkbox'], [role='radio'], [role='switch'], input[type='checkbox'], input[type='radio']",
        )
      )
        return "selection";
      if (element.matches("button, [role='button']")) return "cta";
      if (tag === "a") {
        const style = getComputedStyle(element);
        if (
          style.display.includes("flex") &&
          (parseFloat(style.paddingTop) > 0 || parseFloat(style.paddingLeft) > 0)
        )
          return "cta";
        return element.closest("nav, [role='navigation']") ? "nav-link" : "a";
      }
      if (element.matches("input, textarea")) return "input";
      if (element.matches("select, [role='combobox']")) return "select";
      if (element.matches("dialog, [role='dialog']")) return "dialog";
      if (element.matches("table, [role='table'], [role='grid']")) return "table";
      if (element.matches("[role='tooltip']")) return "tooltip";
      if (element.matches("[role='menu'], [role='menubar']")) return "menu";
      if (element.matches("[role='menuitem'], [role='menuitemcheckbox'], [role='menuitemradio']"))
        return "menu-item";
      if (element.matches("[role='tablist']")) return "tab-list";
      if (element.matches("[role='tabpanel']")) return "tab-panel";
      if (element.matches("figure, picture, video, canvas")) return "media";
      if (element.matches("small, figcaption, caption")) return "caption";
      if (element.matches("code, pre")) return "code";
      if (element.matches("label")) return "label";
      if (element.matches("ul, ol, [role='list']")) return "list";
      if (element.matches("li, [role='listitem']")) return "list-item";
      if (element.matches("[role='navigation']")) return "nav";
      if (element.matches("[role='status']")) return "status";
      if (element.matches("svg") && !element.parentElement?.closest("svg")) return "svg";
      if (tag === "img") return "img";
      if (tag === "span" && element.parentElement?.closest("button, [role='button'], [role='tab']"))
        return "label";
      if (/^h[1-6]$/.test(tag)) return tag;
      if (tag === "body" || tag === "html") return "canvas";
      if (tag === "p") return "body";
      if (
        element.children.length >= 2 &&
        element.children.length <= 20 &&
        /^(div|article|li|section)$/.test(tag)
      ) {
        const style = getComputedStyle(element);
        const hasBoundary =
          parseFloat(style.borderTopWidth) > 0 ||
          parseFloat(style.borderRadius) > 0 ||
          style.boxShadow !== "none" ||
          style.backgroundColor !== "rgba(0, 0, 0, 0)";
        const contentSelector = "h1,h2,h3,h4,h5,h6,[role='heading'],img,figure";
        const hasContent = Array.from(element.children).some(
          (child) =>
            child.matches(contentSelector) ||
            Array.from(child.children)
              .slice(0, 12)
              .some((grandchild) => grandchild.matches(contentSelector)),
        );
        if (
          hasBoundary &&
          hasContent &&
          (parseFloat(style.paddingTop) > 0 || parseFloat(style.paddingLeft) > 0)
        )
          return "card";
        if (/(flex|grid)/.test(style.display)) return "layout";
      }
      if (element.matches("header, main, section, article, footer, nav, aside")) return tag;
      return "element";
    },
  };
  // Reserve early sampling opportunities for each semantic class; repeated
  // links or paragraphs must not exhaust the budget before inputs and media.
  const groups = new Map<string, Element[]>();
  const roles = new Map<Element, string>();
  const nodeIds = new Map(candidates.map((node, index) => [node, index + 1]));
  for (const candidate of candidates) {
    const role = rolesByEvidence.roleOf(candidate);
    roles.set(candidate, role);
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
  // Keep representative treatments ahead of duplicate instances, including lower-page regions.
  for (const [role, group] of groups) {
    const unique = new Map<string, Element>();
    const repeats: Element[] = [];
    for (const node of group) {
      const style = getComputedStyle(node);
      const key = [
        node.tagName,
        style.display,
        style.color,
        style.backgroundColor,
        style.fontFamily,
        style.fontSize,
        style.fontWeight,
        style.padding,
        style.gap,
        style.borderRadius,
        style.borderTopWidth,
        style.boxShadow,
        node.getAttribute("aria-selected"),
        node.hasAttribute("disabled"),
      ].join("|");
      if (unique.has(key)) repeats.push(node);
      else unique.set(key, node);
    }
    groups.set(role, [...unique.values(), ...repeats]);
  }
  const semantic = [...groups.values()];
  const ordered: Element[] = [];
  const largestGroup = Math.max(0, ...semantic.map((group) => group.length));
  for (let index = 0; index < largestGroup; index++)
    for (const group of semantic) {
      const candidate = group[index];
      if (candidate) ordered.push(candidate);
    }

  const elements: ValidatedVisualEvidence["elements"] = [];
  const sampled = new Map<Element, ValidatedVisualEvidence["elements"][number]>();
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

    const role = roles.get(element) ?? "element";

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

    const nodeId = nodeIds.get(element);
    if (nodeId === undefined) continue;
    const states: Record<string, string> = {};
    for (const name of [
      "aria-selected",
      "aria-expanded",
      "aria-pressed",
      "aria-checked",
      "aria-disabled",
      "aria-current",
      "aria-busy",
    ]) {
      const value = element.getAttribute(name);
      if (value && /^(true|false|mixed|page|step|location|date|time)$/.test(value))
        states[name] = value;
    }
    if (element.matches(":disabled")) states.disabled = "true";
    if (element.matches(":checked")) states.checked = "true";
    if (
      ["cta", "tab", "input", "select", "selection", "a", "nav-link", "menu-item"].includes(role)
    ) {
      for (const [state, selector] of [
        ["hovered", ":hover"],
        ["focused", ":focus"],
        ["focus-visible", ":focus-visible"],
        ["active", ":active"],
      ]) {
        if (element.matches(selector)) states[state] = "true";
      }
    }
    const pseudo: NonNullable<
      NonNullable<ValidatedVisualEvidence["elements"][number]["context"]>["pseudo"]
    > = {};
    for (const part of ["before", "after"] as const) {
      const computed = getComputedStyle(element, `::${part}`);
      if (computed.content === "none" || computed.content === "normal") continue;
      pseudo[part] = Object.fromEntries(
        [
          "display",
          "width",
          "height",
          "background-color",
          "color",
          "border-radius",
          "position",
        ].map((property) => [
          property,
          computed.getPropertyValue(property).slice(0, limits.valueChars),
        ]),
      );
    }
    const observation: ValidatedVisualEvidence["elements"][number] = {
      selector: path.join(" > "),
      role,
      text,
      directText,
      ...(elementId &&
      elementId.length <= limits.valueChars &&
      scanned < limits.scanElements &&
      idCounts.get(elementId) === 1
        ? { elementId }
        : {}),
      context: {
        nodeId,
        tag: element.tagName.toLowerCase(),
        ...(element.getAttribute("role")
          ? { semanticRole: (element.getAttribute("role") ?? "").slice(0, 100) }
          : {}),
        x: rect.x + window.scrollX,
        y: rect.y + window.scrollY,
        states,
        ...(Object.keys(pseudo).length ? { pseudo } : {}),
        ...(element instanceof HTMLImageElement && element.naturalWidth && element.naturalHeight
          ? { intrinsicWidth: element.naturalWidth, intrinsicHeight: element.naturalHeight }
          : {}),
      },
      width: rect.width,
      height: rect.height,
      properties: values,
      variables,
    };
    elements.push(observation);
    sampled.set(element, observation);
  }
  for (const [element, observation] of sampled) {
    let parent = element.parentElement;
    while (parent && !sampled.has(parent)) parent = parent.parentElement;
    const parentId = parent ? sampled.get(parent)?.context?.nodeId : undefined;
    if (parentId !== undefined && observation.context) observation.context.parentId = parentId;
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
    "Computed font-family is a declared stack; available platform glyph evidence is collected separately for representative elements.",
    "Generated before/after pseudo-element styles are sampled; third-party overlays are not verified.",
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
