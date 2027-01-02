import type {
  DesignEvidenceLimits,
  ValidatedVisualEvidence,
} from "~/features/scrape/types/design-evidence";

export interface RawEvidence {
  viewport: { width: number; height: number };
  elements: ValidatedVisualEvidence["elements"];
  limitations: string[];
  truncated: boolean;
  sampling: {
    scannedElements: number;
    candidateElements: number;
    totalRoleGroups: number;
    representedRoles: string[];
    uniqueTreatmentCount: number;
    repeatedSkipped: number;
    hiddenSkipped: number;
    a11yOnlyCount: number;
    offscreenRetained: number;
    decorativeIconsRetained: number;
    shadowElementsSampled: number;
  };
}

/**
 * Runs inside the rendered page. Self-contained for Playwright serialization;
 * must not close over module scope or declare nested named functions (`tsx`
 * `keepNames` compatibility).
 */
export function collectEvidenceInPage({
  limits,
  properties,
}: {
  limits: DesignEvidenceLimits;
  properties: string[];
}): RawEvidence {
  const candidates: Element[] = [];
  const shadowDepthByEl = new Map<Element, number>();
  const hostByShadow = new Map<ShadowRoot, Element>();
  const idCounts = new Map<string, number>();
  const docOrderByEl = new Map<Element, number>();
  let scanned = 0;

  // Open ShadowRoot traversal adapted from Playwright `collectRoots` (Apache-2.0).
  // Helpers live on an object literal so esbuild/tsx `keepNames` does not emit `__name(...)`.
  const h = {
    collectRoot(root: Document | ShadowRoot, depth: number) {
      if (depth > 6 || scanned >= limits.scanElements) return;
      if (root instanceof Document && root.documentElement) {
        candidates.push(root.documentElement);
        shadowDepthByEl.set(root.documentElement, 0);
        docOrderByEl.set(root.documentElement, 0);
      }
      const walker = document.createTreeWalker(
        root instanceof Document ? root.documentElement : root,
        NodeFilter.SHOW_ELEMENT,
      );
      while (walker.nextNode() && scanned < limits.scanElements) {
        scanned += 1;
        const node = walker.currentNode;
        if (!(node instanceof Element)) continue;
        candidates.push(node);
        shadowDepthByEl.set(node, depth);
        docOrderByEl.set(node, scanned);
        if (node.id) idCounts.set(node.id, (idCounts.get(node.id) ?? 0) + 1);
        if (node.shadowRoot) {
          hostByShadow.set(node.shadowRoot, node);
          h.collectRoot(node.shadowRoot, depth + 1);
        }
      }
    },
    parentOf(el: Element): Element | null {
      if (el.parentElement) return el.parentElement;
      const rootNode: Node = el.getRootNode();
      return rootNode instanceof ShadowRoot ? (hostByShadow.get(rootNode) ?? null) : null;
    },
    isTransparent(v: string) {
      return (
        !v ||
        v === "transparent" ||
        /^rgba\([^)]*,\s*0(?:\.0+)?\)$/.test(v) ||
        /\/\s*0(?:\.0+)?\s*\)$/.test(v)
      );
    },
    isA11yOnly(el: Element, s: CSSStyleDeclaration, r: DOMRect) {
      const clip = s.clip.replace(/\s+/g, "");
      const clipped =
        clip === "rect(0px,0px,0px,0px)" || s.clipPath.replace(/\s+/g, "").includes("inset(50%)");
      const onePx =
        r.width <= 1.5 &&
        r.height <= 1.5 &&
        s.overflow === "hidden" &&
        (s.position === "absolute" || s.position === "fixed");
      return (clipped || onePx) && Boolean(el.textContent?.trim());
    },
    isDecorativeIcon(el: Element, r: DOMRect): boolean {
      if (el.tagName.toLowerCase() !== "svg" || !r.width || !r.height) return false;
      const control = el.closest("button,[role='button'],[role='tab'],a,[role='menuitem']");
      if (!control || control.closest("[aria-hidden='true']")) return false;
      const s = getComputedStyle(el);
      return Boolean(
        (s.fill && s.fill !== "none" && !h.isTransparent(s.fill)) ||
          (s.stroke && s.stroke !== "none" && !h.isTransparent(s.stroke)),
      );
    },
  };
  h.collectRoot(document, 0);
  const selectorRoles: Array<[string, string]> = [
    ["[role='tab']", "tab"],
    [
      "[role='checkbox'],[role='radio'],[role='switch'],input[type='checkbox'],input[type='radio']",
      "selection",
    ],
    ["button,[role='button']", "cta"],
    ["input,textarea", "input"],
    ["select,[role='combobox']", "select"],
    ["dialog,[role='dialog']", "dialog"],
    ["table,[role='table'],[role='grid']", "table"],
    ["[role='tooltip']", "tooltip"],
    ["[role='menu'],[role='menubar']", "menu"],
    ["[role='menuitem'],[role='menuitemcheckbox'],[role='menuitemradio']", "menu-item"],
    ["[role='tablist']", "tab-list"],
    ["[role='tabpanel']", "tab-panel"],
    ["figure,picture,video,canvas", "media"],
    ["small,figcaption,caption", "caption"],
    ["code,pre", "code"],
    ["label", "label"],
    ["ul,ol,[role='list']", "list"],
    ["li,[role='listitem']", "list-item"],
    ["[role='navigation']", "nav"],
    ["[role='status']", "status"],
  ];
  const rolesHelp = {
    roleOf(el: Element): string {
      const tag = el.tagName.toLowerCase();
      for (const [sel, role] of selectorRoles) if (el.matches(sel)) return role;
      if (tag === "a") {
        const s = getComputedStyle(el);
        if (
          s.display.includes("flex") &&
          (Number.parseFloat(s.paddingTop) > 0 || Number.parseFloat(s.paddingLeft) > 0)
        )
          return "cta";
        return el.closest("nav,[role='navigation']") ? "nav-link" : "a";
      }
      if (tag === "svg" && !el.parentElement?.closest("svg")) return "svg";
      if (tag === "img") return "img";
      if (tag === "span" && el.parentElement?.closest("button,[role='button'],[role='tab']"))
        return "label";
      if (/^h[1-6]$/.test(tag)) return tag;
      if (tag === "body" || tag === "html") return "canvas";
      if (tag === "p") return "body";
      if (
        el.children.length >= 2 &&
        el.children.length <= 20 &&
        /^(div|article|li|section)$/.test(tag)
      ) {
        const s = getComputedStyle(el);
        const hasBorder = ["top", "right", "bottom", "left"].some(
          (side) =>
            Number.parseFloat(s.getPropertyValue(`border-${side}-width`)) > 0 &&
            !["none", "hidden"].includes(s.getPropertyValue(`border-${side}-style`)),
        );
        const hasPadding = ["top", "right", "bottom", "left"].some(
          (side) => Number.parseFloat(s.getPropertyValue(`padding-${side}`)) > 0,
        );
        const hasRadius = (s.borderRadius.match(/-?\d*\.?\d+/g) ?? []).some(
          (n) => Number.parseFloat(n) > 0,
        );
        const hasBoundary =
          hasBorder || hasRadius || s.boxShadow !== "none" || !h.isTransparent(s.backgroundColor);
        const contentSel = "h1,h2,h3,h4,h5,h6,[role='heading'],img,figure";
        const hasContent = Array.from(el.children).some(
          (c) =>
            c.matches(contentSel) ||
            Array.from(c.children)
              .slice(0, 12)
              .some((gc) => gc.matches(contentSel)),
        );
        if (hasBoundary && hasContent && hasPadding) return "card";
        if (/(flex|grid)/.test(s.display)) return "layout";
      }
      return el.matches("header,main,section,article,footer,nav,aside") ? tag : "element";
    },
    buildSelector(element: Element): string {
      const segments: string[] = [];
      let current: Element | null = element;
      while (current && segments.join(" > ").length < limits.selectorChars - 100) {
        const siblings = current.parentElement
          ? Array.from(current.parentElement.children)
          : [current];
        segments.unshift(
          `${current.tagName.toLowerCase()}:nth-child(${siblings.indexOf(current) + 1})`,
        );
        if (!current.parentElement) {
          const rootNode: Node = current.getRootNode();
          const host: Element | undefined =
            rootNode instanceof ShadowRoot ? hostByShadow.get(rootNode) : undefined;
          if (!host) break;
          segments.unshift(">>>");
          current = host;
          continue;
        }
        current = current.parentElement;
      }
      return segments.join(" > ").replace(/\s*>\s*>>>\s*>\s*/g, " >>> ");
    },
  };

  const groups = new Map<string, Element[]>();
  const roles = new Map<Element, string>();
  const nodeIds = new Map(candidates.map((node, index) => [node, index + 1]));
  for (const candidate of candidates) {
    const role = rolesHelp.roleOf(candidate);
    roles.set(candidate, role);
    const group = groups.get(role) ?? [];
    group.push(candidate);
    groups.set(role, group);
  }
  groups
    .get("canvas")
    ?.sort(
      (a, b) =>
        Number(b.tagName.toLowerCase() === "body") - Number(a.tagName.toLowerCase() === "body"),
    );

  let uniqueTreatmentCount = 0;
  for (const [role, group] of groups) {
    const unique = new Map<string, Element>();
    const repeats: Element[] = [];
    for (const node of group) {
      const s = getComputedStyle(node);
      const key = `${node.tagName}|${s.display}|${s.color}|${s.backgroundColor}|${s.backgroundImage !== "none" ? 1 : 0}|${s.fontFamily}|${s.fontSize}|${s.fontWeight}|${s.fontStyle}|${s.textTransform}|${s.padding}|${s.gap}|${s.flexDirection}|${s.gridTemplateColumns}|${s.borderRadius}|${s.borderTopWidth}|${s.borderRightWidth}|${s.borderBottomWidth}|${s.borderLeftWidth}|${s.borderTopStyle}|${s.boxShadow}|${node.getAttribute("aria-selected")}|${node.getAttribute("aria-expanded")}|${node.getAttribute("aria-checked")}|${node.getAttribute("aria-current")}|${node.hasAttribute("disabled")}|${node.getAttribute("aria-hidden")}`;
      if (unique.has(key)) repeats.push(node);
      else unique.set(key, node);
    }
    uniqueTreatmentCount += unique.size;
    groups.set(role, [...unique.values(), ...repeats]);
  }
  const semantic = [...groups.values()];
  const ordered: Element[] = [];
  const maxGroup = Math.max(0, ...semantic.map((g) => g.length));
  for (let i = 0; i < maxGroup; i += 1) {
    for (const group of semantic) if (group[i]) ordered.push(group[i]);
  }

  let repeatedSkipped = 0;
  let hiddenSkipped = 0;
  let a11yOnlyCount = 0;
  let offscreenRetained = 0;
  let decorativeIconsRetained = 0;
  let shadowElementsSampled = 0;
  const elements: ValidatedVisualEvidence["elements"] = [];
  const sampled = new Map<Element, ValidatedVisualEvidence["elements"][number]>();

  for (const element of ordered) {
    if (elements.length >= limits.elements) {
      repeatedSkipped += 1;
      continue;
    }
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    const ariaHiddenHost = element.closest("[aria-hidden='true']");
    const decorativeIcon = Boolean(ariaHiddenHost) && h.isDecorativeIcon(element, rect);
    if (
      !rect.width ||
      !rect.height ||
      style.visibility !== "visible" ||
      style.display === "none" ||
      Number(style.opacity) === 0 ||
      element.closest("[hidden],[inert]") ||
      (ariaHiddenHost && !decorativeIcon)
    ) {
      hiddenSkipped += 1;
      continue;
    }
    if (h.isA11yOnly(element, style, rect)) {
      a11yOnlyCount += 1;
      continue;
    }
    let ancestor = h.parentOf(element);
    let hidden = false;
    while (ancestor) {
      const ps = getComputedStyle(ancestor);
      if (Number(ps.opacity) === 0 || ps.visibility !== "visible") {
        hidden = true;
        break;
      }
      ancestor = h.parentOf(ancestor);
    }
    if (hidden) {
      hiddenSkipped += 1;
      continue;
    }
    const nodeId = nodeIds.get(element);
    if (nodeId === undefined) continue;
    const shadowDepth = shadowDepthByEl.get(element) ?? 0;
    if (shadowDepth > 0) shadowElementsSampled += 1;
    if (decorativeIcon) decorativeIconsRetained += 1;
    if (
      rect.bottom <= 0 ||
      rect.right <= 0 ||
      rect.top >= window.innerHeight ||
      rect.left >= window.innerWidth
    ) {
      offscreenRetained += 1;
    }

    const values: Record<string, string> = {};
    for (const prop of properties)
      values[prop] = style.getPropertyValue(prop).trim().slice(0, limits.valueChars);
    const directText = Array.from(element.childNodes)
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent ?? "")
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
    const elementId = element.getAttribute("id");
    const observation: ValidatedVisualEvidence["elements"][number] = {
      selector: rolesHelp.buildSelector(element),
      role: roles.get(element) ?? "element",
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
        states: {},
        documentOrder: docOrderByEl.get(element) ?? 0,
        ...(shadowDepth > 0 ? { shadowDepth } : {}),
        ...(decorativeIcon ? { decorative: true } : {}),
      },
      width: rect.width,
      height: rect.height,
      properties: values,
    };
    elements.push(observation);
    sampled.set(element, observation);
  }
  for (const [element, observation] of sampled) {
    let parent = h.parentOf(element);
    while (parent && !sampled.has(parent)) parent = h.parentOf(parent);
    const parentId = parent ? sampled.get(parent)?.context?.nodeId : undefined;
    if (parentId !== undefined && observation.context) observation.context.parentId = parentId;
  }

  const truncated = scanned >= limits.scanElements || elements.length >= limits.elements;
  return {
    viewport: { width: window.innerWidth, height: window.innerHeight },
    elements,
    limitations: [
      "Only selected viewport sizes are measured; intermediate widths and interaction states are not verified.",
      "Computed font-family is a declared stack; available platform glyph evidence is collected separately for representative elements.",
      "Generated before/after pseudo-element styles are sampled; third-party overlays are not verified.",
      "Motion properties describe computed declarations; playback, interaction states and visual asset style are not established.",
      ...(truncated
        ? [
            "Only the sampled portion of the DOM was measured; content beyond the sampling limit may contain styles this document does not describe.",
          ]
        : []),
    ],
    truncated,
    sampling: {
      scannedElements: scanned,
      candidateElements: candidates.length,
      totalRoleGroups: groups.size,
      representedRoles: [...new Set(elements.map((el) => el.role))].slice(0, 60),
      uniqueTreatmentCount,
      repeatedSkipped,
      hiddenSkipped,
      a11yOnlyCount,
      offscreenRetained,
      decorativeIconsRetained,
      shadowElementsSampled,
    },
  };
}
