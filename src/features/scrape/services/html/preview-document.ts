import type {
  PreviewSnapshot,
  SnapshotSheet,
} from "~/features/scrape/services/capture/preview-snapshot";
import type { CapturedResources } from "~/features/scrape/services/capture/resources";
import {
  SCRAPE_ARTIFACT_LIMITS,
  SCRAPE_CSS_LIMITS,
  SCRAPE_PREVIEW_LIMITS,
} from "~/features/scrape/types/limits";
import type { PreviewReport } from "~/features/scrape/types/results";
import { cssUrl, resolveResourceUrl, rewriteCss } from "~/features/scrape/utils/css-rewrite";
import { PreviewAssets } from "./preview-assets";

/** Media features as the capture evaluated them: a light `no-preference` view. */
function capturedColorScheme(scheme: "light" | "dark"): string {
  return scheme === "light" ? "(min-width:0px)" : "(min-width:999999px)";
}

/** Splits `layer(â€¦) supports(â€¦) media` and nests the imported CSS accordingly. */
export function wrapCssImport(css: string, condition: string): string {
  let rest = condition;
  let layer: string | null = null;
  let supports: string | null = null;
  const layerMatch = /^layer(?:\(([^)]*)\))?(?=\s|$)/i.exec(rest);
  if (layerMatch) {
    layer = layerMatch[1] ?? "";
    rest = rest.slice(layerMatch[0].length).trim();
  }
  if (/^supports\(/i.test(rest)) {
    let depth = 0;
    let end = "supports".length;
    for (; end < rest.length; end += 1) {
      if (rest[end] === "(") depth += 1;
      else if (rest[end] === ")" && --depth === 0) break;
    }
    supports = rest.slice("supports(".length, end).trim();
    rest = rest.slice(end + 1).trim();
  }
  let wrapped = css;
  if (layer !== null) wrapped = `@layer ${layer}{${wrapped}}`;
  if (supports !== null) {
    const test = /^(\(|not\b|selector\()/i.test(supports) ? supports : `(${supports})`;
    wrapped = `@supports ${test}{${wrapped}}`;
  }
  return rest ? `@media ${rest}{${wrapped}}` : wrapped;
}

function attribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

/**
 * Rebuilds a self-contained preview from the snapshot: stylesheets in cascade
 * order with their imports inlined, and captured resources as `data:` URLs.
 * The result is still untrusted and must go through the preview sanitizer.
 */
export function buildPreviewDocument(
  snapshot: PreviewSnapshot,
  resources: CapturedResources,
): { html: string; report: PreviewReport } {
  const assets = new PreviewAssets(
    resources,
    SCRAPE_ARTIFACT_LIMITS.preview_html -
      SCRAPE_PREVIEW_LIMITS.reservedBytes -
      Buffer.byteLength(snapshot.html),
  );
  let cssBytes = 0;
  let missingStylesheets = 0;

  /** Charges CSS text against both the stylesheet and artifact budgets. */
  function admit(css: string): boolean {
    const bytes = Buffer.byteLength(css);
    if (
      bytes > SCRAPE_CSS_LIMITS.stylesheetBytes ||
      cssBytes + bytes > SCRAPE_CSS_LIMITS.totalBytes ||
      !assets.reserve(bytes)
    ) {
      assets.counts.omitted += 1;
      return false;
    }
    cssBytes += bytes;
    return true;
  }

  function embed(css: string, baseUrl: string, ancestors: readonly string[]): string {
    return rewriteCss(css, {
      definedSelector: true,
      colorScheme: capturedColorScheme,
      url: (value) => {
        const target = resolveResourceUrl(value, baseUrl);
        return cssUrl(target ? (assets.dataUrl(target) ?? target) : value);
      },
      importRule: (value, condition) => {
        const target = resolveResourceUrl(value, baseUrl);
        if (
          !target ||
          ancestors.includes(target) ||
          ancestors.length > SCRAPE_CSS_LIMITS.importDepth
        ) {
          return "";
        }
        const source = assets.text(target);
        if (source === null) {
          assets.counts.missing += 1;
          return "";
        }
        if (!admit(source)) return "";
        const inner = embed(source, target, [...ancestors, target]);
        return wrapCssImport(
          inner,
          rewriteCss(condition, { url: cssUrl, colorScheme: capturedColorScheme }),
        );
      },
    });
  }

  function sheetCss(sheet: SnapshotSheet): string {
    const response = sheet.preferResponse && sheet.href ? assets.text(sheet.href) : null;
    const source = response ?? sheet.cssText;
    if (source === null) {
      missingStylesheets += 1;
      return "";
    }
    if (!admit(source)) return "";
    let css = embed(source, sheet.baseUrl, sheet.href ? [sheet.href] : []);
    if (sheet.media.trim()) {
      const media = rewriteCss(sheet.media, { url: cssUrl, colorScheme: capturedColorScheme });
      css = `@media ${media}{${css}}`;
    }
    // Foreign-content styles are entity-decoded; HTML styles end at `</style`.
    return sheet.foreign
      ? css.replace(/&/g, "&amp;").replace(/</g, "&lt;")
      : css.replace(/<\/style/gi, "<\\/style");
  }

  const sheets = snapshot.sheets.map(sheetCss);
  const declarations = snapshot.declarations.map(({ css, baseUrl }) =>
    attribute(embed(css, baseUrl, [])),
  );
  const references = snapshot.assets.map((url) => attribute(assets.dataUrl(url) ?? url));
  const values: Record<string, string[]> = { s: sheets, d: declarations, a: references };
  let html = snapshot.html.replace(
    new RegExp(`${snapshot.marker}([sda])(\\d+)_`, "g"),
    (_match, kind: string, index: string) => values[kind]?.[Number(index)] ?? "",
  );
  if (snapshot.forceLightScheme) {
    html = html.replace(
      /<head[^>]*>/i,
      "$&<style>:root{color-scheme:only light!important}</style>",
    );
  }
  return {
    html,
    report: {
      source: "snapshot",
      stylesheets: snapshot.sheets.length,
      missingStylesheets,
      embeddedResources: assets.counts.embedded,
      missingResources: assets.counts.missing,
      omittedResources: assets.counts.omitted,
    },
  };
}
