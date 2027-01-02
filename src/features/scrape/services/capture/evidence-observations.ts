import type {
  ValidatedVisualEvidence,
  VisualElementEvidence,
} from "~/features/scrape/types/design-evidence";
import { normalizeColor } from "~/features/scrape/utils/design/color-parse";
import { primaryFontFamily } from "~/features/scrape/utils/design/normalize-typography";
import { buildCustomPropertiesEvidence, extractGradientColorStops } from "./evidence-css";
import type { CollectedStyleDeclarationsResult } from "./evidence-declarations";

type ColorObservation = NonNullable<ValidatedVisualEvidence["colorObservations"]>[number];
type TypographyObservation = NonNullable<ValidatedVisualEvidence["typographyObservations"]>[number];
type MotionObservations = NonNullable<ValidatedVisualEvidence["motionObservations"]>;
type CssEvidence = NonNullable<ValidatedVisualEvidence["cssEvidence"]>;
type ActiveAnimation = MotionObservations["activeAnimations"][number];

const COLOR_PROPERTY_CATEGORIES: Array<[string, ColorObservation["propertyCategory"]]> = [
  ["color", "foreground"],
  ["background-color", "background"],
  ["border-top-color", "border"],
  ["border-right-color", "border"],
  ["border-bottom-color", "border"],
  ["border-left-color", "border"],
  ["outline-color", "outline"],
  ["fill", "svg-fill"],
  ["stroke", "svg-stroke"],
];

function viewportKeyFor(width: number): string {
  if (width >= 1024) return "desktop";
  if (width >= 768) return "tablet";
  return "mobile";
}

export interface CompactObservationsResult {
  colorObservations: ColorObservation[];
  typographyObservations: TypographyObservation[];
  cssEvidence: CssEvidence;
  motionObservations: MotionObservations;
  compaction: {
    colorObsRaw: number;
    colorObsCompact: number;
    typographyObsRaw: number;
    typographyObsCompact: number;
    duplicateStyleRecordsEliminated: number;
  };
}

/**
 * Normalizes and compacts capture-level color, typography, custom-property,
 * and motion observations without performing semantic role assignment (DI-03).
 */
export function buildCompactObservations(input: {
  elements: VisualElementEvidence[];
  viewport: { width: number; height: number };
  colorScheme: "auto" | "light" | "dark";
  cssom: CollectedStyleDeclarationsResult;
  cdpMediaQueries: { condition: string; active: boolean; source: "cdp" }[];
  activeAnimations: ActiveAnimation[];
}): CompactObservationsResult {
  const { elements, viewport, colorScheme, cssom, cdpMediaQueries, activeAnimations } = input;
  const vpKey = viewportKeyFor(viewport.width);
  const byNodeId = new Map<number, VisualElementEvidence>();
  for (const element of elements) {
    if (element.context) byNodeId.set(element.context.nodeId, element);
  }

  const nearestOpaqueParentBg = (element: VisualElementEvidence): string | undefined => {
    let cursorId = element.context?.parentId;
    for (let depth = 0; cursorId !== undefined && depth < 32; depth += 1) {
      const ancestor = byNodeId.get(cursorId);
      if (!ancestor) break;
      const bg = ancestor.properties["background-color"]?.trim();
      if (bg) {
        const parsed = normalizeColor(bg);
        if (parsed && !parsed.isNoOp) return bg.slice(0, 300);
      }
      cursorId = ancestor.context?.parentId;
    }
    return undefined;
  };
  let colorObsRaw = 0;
  const colorMap = new Map<string, ColorObservation>();
  const addColor = (
    raw: string,
    category: ColorObservation["propertyCategory"],
    element: VisualElementEvidence,
  ) => {
    const ctx = element.context;
    if (!ctx) return;
    const normalized = normalizeColor(raw);
    if (!normalized || normalized.isNoOp) return;
    colorObsRaw += 1;
    const parentBg = nearestOpaqueParentBg(element);
    const blendedBg = ctx.blendedBackground?.slice(0, 300);
    const key = [normalized.key, category, parentBg ?? "", blendedBg ?? ""].join("|");
    const existing = colorMap.get(key);
    if (existing) {
      existing.count += 1;
      if (existing.elementNodeIds.length < 120) existing.elementNodeIds.push(ctx.nodeId);
      return;
    }
    if (colorMap.size >= 240) return;
    colorMap.set(key, {
      original: raw.slice(0, 300),
      normalized: normalized.css.slice(0, 300),
      space: normalized.space.slice(0, 40),
      alpha: Math.max(0, Math.min(1, normalized.a)),
      inSrgbGamut: normalized.inSrgbGamut,
      propertyCategory: category,
      ...(parentBg ? { parentBg } : {}),
      ...(blendedBg ? { blendedBg } : {}),
      viewportKey: vpKey,
      themeContext: colorScheme,
      elementNodeIds: [ctx.nodeId],
      count: 1,
    });
  };
  for (const element of elements) {
    const props = element.properties;
    for (const [prop, category] of COLOR_PROPERTY_CATEGORIES) {
      if ((prop === "fill" || prop === "stroke") && element.role !== "svg") continue;
      if (prop.startsWith("border-")) {
        const w = Number.parseFloat(props[prop.replace("color", "width")] ?? "0");
        const st = props[prop.replace("color", "style")] ?? "none";
        if (!(w > 0) || st === "none" || st === "hidden") continue;
      }
      if (prop === "outline-color") {
        const w = Number.parseFloat(props["outline-width"] ?? "0");
        const st = props["outline-style"] ?? "none";
        if (!(w > 0) || st === "none" || st === "hidden") continue;
      }
      const value = props[prop];
      if (value) addColor(value, category, element);
    }
    const bgImg = props["background-image"];
    if (bgImg) {
      for (const stop of extractGradientColorStops(bgImg)) addColor(stop, "gradient-stop", element);
    }
  }

  let typographyObsRaw = 0;
  const typeMap = new Map<string, TypographyObservation>();
  for (const element of elements) {
    const ctx = element.context;
    const hasText = Boolean(element.directText?.trim() || element.text.trim());
    if (!ctx || (!hasText && !["input", "select", "selection"].includes(element.role))) continue;
    const props = element.properties;
    const familyStack = (props["font-family"] ?? "").trim().slice(0, 500);
    const fontSize = (props["font-size"] ?? "").trim().slice(0, 60);
    if (!familyStack || !(Number.parseFloat(fontSize) > 0)) continue;
    typographyObsRaw += 1;
    const fontWeight = (props["font-weight"] ?? "400").trim().slice(0, 40);
    const fontStyle = (props["font-style"] ?? "normal").trim().slice(0, 40);
    const lineHeight = (props["line-height"] ?? "normal").trim().slice(0, 60);
    const letterSpacing = (props["letter-spacing"] ?? "normal").trim().slice(0, 60);
    const textTransform = (props["text-transform"] ?? "none").trim().slice(0, 40);
    const key = [
      familyStack,
      fontSize,
      fontWeight,
      fontStyle,
      lineHeight,
      letterSpacing,
      textTransform,
    ].join("|");
    const rendered = (ctx.platformFonts ?? [])
      .filter((font) => font.glyphCount > 0)
      .map((font) => font.family.slice(0, 200))
      .filter(Boolean);
    const existing = typeMap.get(key);
    if (existing) {
      existing.count += 1;
      if (!existing.roles.includes(element.role) && existing.roles.length < 24) {
        existing.roles.push(element.role);
      }
      if (existing.elementNodeIds.length < 120) existing.elementNodeIds.push(ctx.nodeId);
      if (rendered.length) {
        existing.renderedFamilies = [
          ...new Set([...(existing.renderedFamilies ?? []), ...rendered]),
        ].slice(0, 8);
      }
      continue;
    }
    if (typeMap.size >= 120) continue;
    typeMap.set(key, {
      familyStack,
      declaredFamily: primaryFontFamily(familyStack).slice(0, 200),
      ...(rendered.length ? { renderedFamilies: [...new Set(rendered)].slice(0, 8) } : {}),
      fontSize,
      fontWeight,
      fontStyle,
      lineHeight,
      letterSpacing,
      textTransform,
      roles: [element.role],
      elementNodeIds: [ctx.nodeId],
      count: 1,
    });
  }

  const mergedMedia = new Map<string, CssEvidence["mediaQueries"][number]>();
  for (const entry of [...cssom.mediaQueries, ...cdpMediaQueries]) {
    if (mergedMedia.size >= 80) break;
    const key = `${entry.condition}|${entry.active}`;
    if (!mergedMedia.has(key)) mergedMedia.set(key, entry);
  }
  const activeMediaConditions = new Set(
    [...mergedMedia.values()].filter((m) => m.active).map((m) => m.condition),
  );
  const customProperties = buildCustomPropertiesEvidence(elements, cssom, activeMediaConditions);

  const motionMap = new Map<string, MotionObservations["declared"][number]>();
  for (const element of elements) {
    const ctx = element.context;
    if (!ctx) continue;
    const p = element.properties;
    const hasTransition = (p["transition-duration"] ?? "")
      .split(",")
      .some((v) => Number.parseFloat(v) > 0);
    const hasAnim = Boolean(p["animation-name"] && p["animation-name"] !== "none");
    const hasTransform = Boolean(p.transform && p.transform !== "none");
    if (!hasTransition && !hasAnim && !hasTransform) continue;
    const entry = {
      ...(hasTransition && p["transition-property"]
        ? { transitionProperty: p["transition-property"].slice(0, 300) }
        : {}),
      ...(hasTransition && p["transition-duration"]
        ? { transitionDuration: p["transition-duration"].slice(0, 200) }
        : {}),
      ...(hasTransition && p["transition-timing-function"]
        ? { transitionTiming: p["transition-timing-function"].slice(0, 300) }
        : {}),
      ...(hasTransition && p["transition-delay"] && p["transition-delay"] !== "0s"
        ? { transitionDelay: p["transition-delay"].slice(0, 200) }
        : {}),
      ...(hasAnim && p["animation-name"]
        ? { animationName: p["animation-name"].slice(0, 200) }
        : {}),
      ...(hasAnim && p["animation-duration"]
        ? { animationDuration: p["animation-duration"].slice(0, 200) }
        : {}),
      ...(hasAnim && p["animation-timing-function"]
        ? { animationTiming: p["animation-timing-function"].slice(0, 300) }
        : {}),
      ...(hasAnim && p["animation-delay"] && p["animation-delay"] !== "0s"
        ? { animationDelay: p["animation-delay"].slice(0, 200) }
        : {}),
      ...(hasAnim && p["animation-iteration-count"]
        ? { animationIteration: p["animation-iteration-count"].slice(0, 100) }
        : {}),
      ...(hasTransform && p.transform ? { transform: p.transform.slice(0, 500) } : {}),
    };
    const key = JSON.stringify(entry);
    const existing = motionMap.get(key);
    if (existing) {
      if (existing.elementNodeIds.length < 80) existing.elementNodeIds.push(ctx.nodeId);
    } else if (motionMap.size < 60) {
      motionMap.set(key, { elementNodeIds: [ctx.nodeId], ...entry });
    }
  }

  const colorObservations = [...colorMap.values()];
  const typographyObservations = [...typeMap.values()];
  return {
    colorObservations,
    typographyObservations,
    cssEvidence: {
      mediaQueries: [...mergedMedia.values()],
      customProperties,
      visitedRules: cssom.visitedRules,
      visitedSheets: cssom.visitedSheets,
      crossOriginSheetsSkipped: cssom.crossOriginSheetsSkipped,
      truncated: cssom.truncated,
    },
    motionObservations: {
      declared: [...motionMap.values()],
      keyframes: cssom.keyframes.slice(0, 40),
      activeAnimations: activeAnimations.slice(0, 40),
      reducedMotionQueries: cssom.reducedMotionQueries.slice(0, 20),
      stateSelectors: cssom.stateSelectors.slice(0, 60),
    },
    compaction: {
      colorObsRaw,
      colorObsCompact: colorObservations.length,
      typographyObsRaw,
      typographyObsCompact: typographyObservations.length,
      duplicateStyleRecordsEliminated:
        Math.max(0, colorObsRaw - colorObservations.length) +
        Math.max(0, typographyObsRaw - typographyObservations.length),
    },
  };
}
