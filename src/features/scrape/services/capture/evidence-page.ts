import type {
  DesignEvidenceLimits,
  ValidatedVisualEvidence,
} from "~/features/scrape/types/design-evidence";
import type { RawEvidence } from "./evidence-constants";

/**
 * Runs inside the rendered page. Self-contained for Playwright serialization;
 * helpers live on object literals so `tsx` `keepNames` does not emit `__name`.
 */
export function collectEvidenceInPage({
  limits,
  properties,
  selectorRoles,
  structuralRoleList,
}: {
  limits: DesignEvidenceLimits;
  properties: string[];
  selectorRoles: Array<[string, string]>;
  structuralRoleList: string[];
}): RawEvidence {
  const candidates: Element[] = [];
  const shadowDepthByEl = new Map<Element, number>();
  const hostByShadow = new Map<ShadowRoot, Element>();
  const docOrderByEl = new Map<Element, number>();
  let scanned = 0;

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
    isUniqueIdInRoot(el: Element, id: string): boolean {
      if (!id || id.length > limits.valueChars) return false;
      try {
        const rootNode: Node = el.getRootNode();
        const scope: ParentNode =
          rootNode instanceof ShadowRoot || rootNode instanceof Document ? rootNode : document;
        return scope.querySelectorAll(`[id="${CSS.escape(id)}"]`).length === 1;
      } catch {
        return false;
      }
    },
    isVisible(el: Element): { ok: boolean; decorative: boolean; a11y: boolean } {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const ariaHiddenHost = el.closest("[aria-hidden='true']");
      const decorative = Boolean(ariaHiddenHost) && h.isDecorativeIcon(el, r);
      if (
        !r.width ||
        !r.height ||
        s.visibility !== "visible" ||
        s.display === "none" ||
        Number(s.opacity) === 0 ||
        el.closest("[hidden],[inert]") ||
        (ariaHiddenHost && !decorative)
      )
        return { ok: false, decorative: false, a11y: false };
      if (h.isA11yOnly(el, s, r)) return { ok: false, decorative: false, a11y: true };
      let anc = h.parentOf(el);
      while (anc) {
        const ps = getComputedStyle(anc);
        if (Number(ps.opacity) === 0 || ps.visibility !== "visible")
          return { ok: false, decorative: false, a11y: false };
        anc = h.parentOf(anc);
      }
      return { ok: true, decorative, a11y: false };
    },
  };
  h.collectRoot(document, 0);

  const structuralRoles = new Set(structuralRoleList);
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
  const chosen: Element[] = [];
  const chosenSet = new Set<Element>();
  const decorativeMap = new Map<Element, boolean>();
  for (const element of ordered) {
    if (chosen.length >= limits.elements) {
      repeatedSkipped += 1;
      continue;
    }
    const vis = h.isVisible(element);
    if (!vis.ok) {
      if (vis.a11y) a11yOnlyCount += 1;
      else hiddenSkipped += 1;
      continue;
    }
    chosen.push(element);
    chosenSet.add(element);
    decorativeMap.set(element, vis.decorative);
  }

  // Structural ancestor promotion (p2.md §10): retain missed structural/host
  // ancestors by filling free budget or swapping repeated leaf duplicates.
  const roleCounts = new Map<string, number>();
  for (const el of chosen) {
    const r = roles.get(el) ?? "element";
    roleCounts.set(r, (roleCounts.get(r) ?? 0) + 1);
  }
  const promoted = new Set<Element>();
  const promo = {
    add(anc: Element, role: string, replaceIdx = -1) {
      if (replaceIdx >= 0) {
        const removed = chosen[replaceIdx];
        if (removed) {
          const rr = roles.get(removed) ?? "element";
          roleCounts.set(rr, (roleCounts.get(rr) ?? 1) - 1);
          chosenSet.delete(removed);
        }
        chosen[replaceIdx] = anc;
      } else chosen.push(anc);
      chosenSet.add(anc);
      promoted.add(anc);
      roleCounts.set(role, (roleCounts.get(role) ?? 0) + 1);
    },
  };
  for (const el of [...chosen]) {
    for (let anc = h.parentOf(el); anc; anc = h.parentOf(anc)) {
      const r = roles.get(anc) ?? "element";
      if (
        chosenSet.has(anc) ||
        !nodeIds.has(anc) ||
        (!structuralRoles.has(r) && !anc.shadowRoot) ||
        !h.isVisible(anc).ok
      )
        continue;
      if (chosen.length < limits.elements) promo.add(anc, r);
      else {
        const swapIdx = [...chosen].findLastIndex((c) => {
          const cr = roles.get(c) ?? "element";
          return (
            !structuralRoles.has(cr) &&
            cr !== "canvas" &&
            !c.shadowRoot &&
            (roleCounts.get(cr) ?? 0) >= 3 &&
            !promoted.has(c)
          );
        });
        if (swapIdx >= 0) promo.add(anc, r, swapIdx);
      }
    }
  }
  chosen.sort(
    (a, b) =>
      Number(b.tagName.toLowerCase() === "body") - Number(a.tagName.toLowerCase() === "body") ||
      (nodeIds.get(a) ?? 0) - (nodeIds.get(b) ?? 0),
  );

  const elements: ValidatedVisualEvidence["elements"] = [];
  const sampled = new Map<Element, ValidatedVisualEvidence["elements"][number]>();
  for (const element of chosen) {
    const nodeId = nodeIds.get(element);
    if (nodeId === undefined) continue;
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    const shadowDepth = shadowDepthByEl.get(element) ?? 0;
    const decorativeIcon = decorativeMap.get(element) === true;
    const values: Record<string, string> = {};
    for (const prop of properties)
      values[prop] = style.getPropertyValue(prop).trim().slice(0, limits.valueChars);
    const hasTextNode = Array.from(element.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE);
    const directText = hasTextNode
      .map((n) => n.textContent ?? "")
      .join("")
      .replace(/\s+/g, " ")
      .slice(0, 120);
    // biome-ignore lint/performance/useDomNodeTextContent: innerText reflects rendered text and excludes script/hidden descendants.
    const rawText = element instanceof HTMLElement ? element.innerText : element.textContent;
    const text = (rawText ?? "").replace(/\s+/g, " ").slice(0, 120);
    const elementId = element.getAttribute("id");
    const observation: ValidatedVisualEvidence["elements"][number] = {
      selector: rolesHelp.buildSelector(element),
      role: roles.get(element) ?? "element",
      text,
      directText,
      ...(elementId && h.isUniqueIdInRoot(element, elementId) ? { elementId } : {}),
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
    truncated,
    sampling: {
      scannedElements: scanned,
      candidateElements: candidates.length,
      totalRoleGroups: groups.size,
      uniqueTreatmentCount,
      repeatedSkipped,
      hiddenSkipped,
      a11yOnlyCount,
    },
  };
}
