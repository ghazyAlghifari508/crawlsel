import type {
  DesignEvidenceLimits,
  ValidatedVisualEvidence,
} from "~/features/scrape/types/design-evidence";

type CollectedFont = ValidatedVisualEvidence["fonts"][number];
type FontResourceMeta = NonNullable<ValidatedVisualEvidence["fontResources"]>[number];
type ActiveAnimation = NonNullable<
  NonNullable<ValidatedVisualEvidence["motionObservations"]>["activeAnimations"]
>[number];
type ElementContext = NonNullable<ValidatedVisualEvidence["elements"][number]["context"]>;

export interface PageRuntimeMeta {
  devicePixelRatio: number;
  documentScrollWidth: number;
  documentScrollHeight: number;
  fonts: CollectedFont[];
  fontResources: FontResourceMeta[];
  activeAnimations: ActiveAnimation[];
}

export interface ElementExtrasEntry {
  nodeId: number;
  states: Record<string, string>;
  variables: Record<string, string>;
  idRefs?: ElementContext["idRefs"];
  svgMeta?: ElementContext["svgMeta"];
  assetMeta?: ElementContext["assetMeta"];
  pseudo?: ElementContext["pseudo"];
  hasInlineStyle?: boolean;
  intrinsicWidth?: number;
  intrinsicHeight?: number;
}

/**
 * Collects document runtime metadata, prioritized font resources (loaded
 * first, RC-05), and active animations distinct from declared CSS.
 * Self-contained for Playwright serialization.
 */
export function collectPageRuntimeMeta({
  limits,
}: {
  limits: DesignEvidenceLimits;
}): PageRuntimeMeta {
  const statusRank: Record<CollectedFont["status"], number> = {
    loaded: 0,
    loading: 1,
    error: 2,
    unloaded: 3,
  };
  const allFonts = Array.from(document.fonts).map((font) => {
    const status: CollectedFont["status"] =
      font.status === "loaded" || font.status === "loading" || font.status === "error"
        ? font.status
        : "unloaded";
    return {
      family: font.family.slice(0, 500),
      weight: font.weight.slice(0, 100),
      status,
      ...(font.style ? { style: font.style.slice(0, 60) } : {}),
      ...(font.stretch ? { stretch: font.stretch.slice(0, 60) } : {}),
      ...(font.unicodeRange ? { unicodeRange: font.unicodeRange.slice(0, 500) } : {}),
      ...(font.display ? { display: font.display.slice(0, 40) } : {}),
    };
  });
  allFonts.sort((a, b) => statusRank[a.status] - statusRank[b.status]);
  const fontResources: FontResourceMeta[] = allFonts.slice(0, limits.fonts);
  const fonts: CollectedFont[] = fontResources.map(({ family, weight, status }) => ({
    family,
    weight,
    status,
  }));

  const activeAnimations: ActiveAnimation[] = [];
  if (typeof document.getAnimations === "function") {
    for (const anim of document.getAnimations().slice(0, 40)) {
      const timing = anim.effect?.getTiming?.();
      const isCssAnim = typeof CSSAnimation !== "undefined" && anim instanceof CSSAnimation;
      const isCssTrans = typeof CSSTransition !== "undefined" && anim instanceof CSSTransition;
      const name = isCssAnim
        ? anim.animationName
        : isCssTrans
          ? anim.transitionProperty
          : anim.id || undefined;
      activeAnimations.push({
        ...(name ? { name: name.slice(0, 160) } : {}),
        playState: anim.playState.slice(0, 40),
        type: isCssTrans ? "css-transition" : isCssAnim ? "css-animation" : "web-animation",
        ...(typeof timing?.duration === "number" && Number.isFinite(timing.duration)
          ? { durationMs: Math.max(0, timing.duration) }
          : {}),
      });
    }
  }

  return {
    devicePixelRatio: window.devicePixelRatio || 1,
    documentScrollWidth: document.documentElement.scrollWidth,
    documentScrollHeight: document.documentElement.scrollHeight,
    fonts,
    fontResources,
    activeAnimations,
  };
}

/**
 * Collects ARIA `idRef` links, SVG/asset metadata, pseudo-element styles, and
 * inline-style provenance for sampled elements (supporting open Shadow DOM
 * `>>>` selectors). Self-contained for Playwright serialization.
 */
export function collectElementExtrasInPage({
  targets,
  valueChars,
  maxVariables,
}: {
  targets: { nodeId: number; selector: string; role: string }[];
  valueChars: number;
  maxVariables: number;
}): ElementExtrasEntry[] {
  // Object literal methods avoid esbuild/tsx `keepNames` emitting `__name(...)`.
  const h = {
    resolveElement(selector: string): Element | null {
      try {
        const parts = selector.split(" >>> ");
        let scope: Document | ShadowRoot = document;
        let found: Element | null = null;
        for (let i = 0; i < parts.length; i += 1) {
          const part = parts[i];
          if (!part) return null;
          found = scope.querySelector(part);
          if (!found) return null;
          if (i < parts.length - 1) {
            if (!found.shadowRoot) return null;
            scope = found.shadowRoot;
          }
        }
        return found;
      } catch {
        return null;
      }
    },
    isTransparent(value: string): boolean {
      return (
        !value ||
        value === "transparent" ||
        /^rgba\([^)]*,\s*0(?:\.0+)?\)$/.test(value) ||
        /\/\s*0(?:\.0+)?\s*\)$/.test(value)
      );
    },
    readIds(el: Element, attr: string): string[] | undefined {
      const ids = (el.getAttribute(attr) ?? "")
        .trim()
        .split(/\s+/)
        .filter((id) => id.length > 0 && id.length <= 120)
        .slice(0, 8);
      return ids.length ? ids : undefined;
    },
  };
  const pseudoProps = [
    "display",
    "width",
    "height",
    "background-color",
    "color",
    "border-radius",
    "position",
    "border-top-width",
    "border-top-style",
    "border-top-color",
    "box-shadow",
    "opacity",
    "transform",
    "font-size",
  ];
  const imgSrcCounts = new Map<string, number>();
  const svgKeyCounts = new Map<string, number>();
  const resolvedTargets: { nodeId: number; role: string; element: Element }[] = [];
  for (const target of targets) {
    const element = h.resolveElement(target.selector);
    if (!element) continue;
    resolvedTargets.push({ nodeId: target.nodeId, role: target.role, element });
    if (element instanceof HTMLImageElement && (element.currentSrc || element.src)) {
      const key = `${element.naturalWidth}x${element.naturalHeight}|${(element.currentSrc || element.src).slice(0, 80)}`;
      imgSrcCounts.set(key, (imgSrcCounts.get(key) ?? 0) + 1);
    }
    if (target.role === "svg") {
      const shapes = element.querySelectorAll("path,circle,rect,line,polyline,polygon").length;
      const key = `${element.getAttribute("viewBox") ?? ""}|${shapes}`;
      svgKeyCounts.set(key, (svgKeyCounts.get(key) ?? 0) + 1);
    }
  }

  const results: ElementExtrasEntry[] = [];
  for (const { nodeId, role, element } of resolvedTargets) {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    const forId = element.getAttribute("for")?.trim().slice(0, 120);
    const ariaControls = h.readIds(element, "aria-controls");
    const ariaLabelledBy = h.readIds(element, "aria-labelledby");
    const ariaDescribedBy = h.readIds(element, "aria-describedby");
    const ariaOwns = h.readIds(element, "aria-owns");
    const idRefs =
      forId || ariaControls || ariaLabelledBy || ariaDescribedBy || ariaOwns
        ? {
            ...(forId ? { for: forId } : {}),
            ...(ariaControls ? { ariaControls } : {}),
            ...(ariaLabelledBy ? { ariaLabelledBy } : {}),
            ...(ariaDescribedBy ? { ariaDescribedBy } : {}),
            ...(ariaOwns ? { ariaOwns } : {}),
          }
        : undefined;

    const pseudo: NonNullable<ElementContext["pseudo"]> = {};
    for (const part of ["before", "after"] as const) {
      const comp = getComputedStyle(element, `::${part}`);
      if (comp.content === "none" || comp.content === "normal") continue;
      pseudo[part] = Object.fromEntries(
        pseudoProps.map((prop) => [prop, comp.getPropertyValue(prop).slice(0, valueChars)]),
      );
    }

    let svgMeta: ElementContext["svgMeta"];
    if (role === "svg") {
      const viewBox = element.getAttribute("viewBox")?.slice(0, 120);
      const pathCount = element.querySelectorAll("path,circle,rect,line,polyline,polygon").length;
      const key = `${viewBox ?? ""}|${pathCount}`;
      const category: NonNullable<ElementContext["svgMeta"]>["category"] = element.closest("defs")
        ? "definition"
        : Math.max(rect.width, rect.height) <= 48
          ? "icon"
          : element.getAttribute("aria-hidden") === "true"
            ? "decorative-bg"
            : "illustration";
      svgMeta = {
        ...(viewBox ? { viewBox } : {}),
        hasFill: Boolean(style.fill && style.fill !== "none" && !h.isTransparent(style.fill)),
        hasStroke: Boolean(
          style.stroke && style.stroke !== "none" && !h.isTransparent(style.stroke),
        ),
        ...(style.strokeWidth && style.strokeWidth !== "1px"
          ? { strokeWidth: style.strokeWidth.slice(0, 40) }
          : {}),
        category,
        pathCount,
        ...((svgKeyCounts.get(key) ?? 0) > 1 ? { repeatedKey: key.slice(0, 160) } : {}),
      };
    }

    let assetMeta: ElementContext["assetMeta"];
    if (element instanceof HTMLImageElement) {
      const kind: "img" | "picture" = element.closest("picture") ? "picture" : "img";
      const srcKey = `${element.naturalWidth}x${element.naturalHeight}|${(element.currentSrc || element.src).slice(0, 80)}`;
      assetMeta = {
        kind,
        ...(element.naturalWidth > 0 && element.naturalHeight > 0
          ? {
              aspectRatio: Math.round((element.naturalWidth / element.naturalHeight) * 1000) / 1000,
            }
          : {}),
        ...(element.hasAttribute("srcset") ? { hasSrcset: true } : {}),
        ...(element.getAttribute("sizes")
          ? { sizes: (element.getAttribute("sizes") ?? "").slice(0, 250) }
          : {}),
        ...(element.currentSrc && element.hasAttribute("srcset")
          ? { responsiveSelected: true }
          : {}),
        loaded: element.complete && element.naturalWidth > 0,
        ...((imgSrcCounts.get(srcKey) ?? 0) > 1 ? { repeated: true } : {}),
      };
    } else if (role === "media") {
      const tag = element.tagName.toLowerCase();
      const kind: "video" | "canvas" | "picture" =
        tag === "video" ? "video" : tag === "canvas" ? "canvas" : "picture";
      assetMeta = {
        kind,
        ...(rect.height > 0
          ? { aspectRatio: Math.round((rect.width / rect.height) * 1000) / 1000 }
          : {}),
      };
    } else if (style.backgroundImage !== "none" && /url\s*\(/i.test(style.backgroundImage)) {
      assetMeta = { kind: "bg-image" };
    }

    const hasInlineStyle = element instanceof HTMLElement && element.style.length > 0;
    const intrinsicWidth =
      element instanceof HTMLImageElement && element.naturalWidth > 0
        ? element.naturalWidth
        : undefined;
    const intrinsicHeight =
      element instanceof HTMLImageElement && element.naturalHeight > 0
        ? element.naturalHeight
        : undefined;
    const interactive = new Set([
      "cta",
      "tab",
      "input",
      "select",
      "selection",
      "a",
      "nav-link",
      "menu-item",
    ]);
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
      const val = element.getAttribute(name);
      if (val && /^(true|false|mixed|page|step|location|date|time)$/.test(val)) states[name] = val;
    }
    if (element.matches(":disabled")) states.disabled = "true";
    if (element.matches(":checked")) states.checked = "true";
    if (interactive.has(role)) {
      for (const [st, sel] of [
        ["hovered", ":hover"],
        ["focused", ":focus"],
        ["focus-visible", ":focus-visible"],
        ["active", ":active"],
      ]) {
        if (element.matches(sel)) states[st] = "true";
      }
    }
    const variables: Record<string, string> = {};
    let varCount = 0;
    for (let i = 0; i < style.length && varCount < maxVariables; i += 1) {
      const prop = style.item(i);
      if (!/^--[\w-]+$/.test(prop)) continue;
      const val = style.getPropertyValue(prop).trim().slice(0, valueChars);
      if (!/^(?:#|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(|[a-z]+$)/i.test(val)) continue;
      variables[prop] = val;
      varCount += 1;
    }
    results.push({
      nodeId,
      states,
      variables,
      ...(idRefs ? { idRefs } : {}),
      ...(svgMeta ? { svgMeta } : {}),
      ...(assetMeta ? { assetMeta } : {}),
      ...(Object.keys(pseudo).length ? { pseudo } : {}),
      ...(hasInlineStyle ? { hasInlineStyle: true } : {}),
      ...(intrinsicWidth ? { intrinsicWidth } : {}),
      ...(intrinsicHeight ? { intrinsicHeight } : {}),
    });
  }
  return results;
}
