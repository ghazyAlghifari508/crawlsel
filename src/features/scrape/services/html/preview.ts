import { SCRAPE_PREVIEW_META_CSP } from "~/lib/security-headers";
import {
  type PreviewResourceResolver,
  parseAttributes,
  rebuildStartTag,
  sanitizeCss,
} from "./preview-policy";

/**
 * Safe visual-preview preparation.
 *
 * The preview document is untrusted page markup reduced to a self-contained,
 * script-free static snapshot: active elements are removed, event handlers and
 * navigation attributes are stripped or made inert, remote resources are
 * dropped, CSS is restricted to embedded data URLs and local fragments, and a
 * restrictive CSP is embedded. The runtime additionally frames this document
 * with an empty `sandbox` attribute.
 */

/** Keeps a scroll-locked root scrollable without overriding page layout. */
const PREVIEW_SCROLL_STYLE = "<style data-crawlsel-preview>html{overflow-y:auto!important}</style>";

const FORBIDDEN_ELEMENTS: Record<string, true> = {
  script: true,
  iframe: true,
  object: true,
  embed: true,
  applet: true,
  base: true,
  link: true,
  frame: true,
  frameset: true,
  portal: true,
  // Rendered (noscript) or parsed differently (raw text) once scripting is off.
  noscript: true,
  noembed: true,
  noframes: true,
  plaintext: true,
  xmp: true,
};

const SVG_ANIMATION_ELEMENTS: Record<string, true> = {
  animate: true,
  animatemotion: true,
  animatetransform: true,
  set: true,
};

const VOID_OR_RAW_REMOVED: Record<string, true> = {
  base: true,
  link: true,
  frame: true,
  embed: true,
};

function findTagEnd(html: string, start: number): number {
  let quote: string | null = null;
  for (let index = start; index < html.length; index += 1) {
    const char = html[index];
    if (quote) {
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === ">") return index;
  }
  return html.length;
}

function skipElement(html: string, name: string, start: number): number {
  if (VOID_OR_RAW_REMOVED[name] === true) return start;
  const close = new RegExp(`</${name}\\s*>`, "i");
  const rest = html.slice(start);
  const match = close.exec(rest);
  return match ? start + match.index + match[0].length : html.length;
}

/**
 * Converts extracted page HTML into a safe, self-contained preview document.
 * The source HTML is never mutated; the sanitized copy is a separate artifact.
 */
export function sanitizePreviewHtml(
  html: string,
  resources?: {
    resolve: PreviewResourceResolver;
    stylesheet: (path: string, condition?: string) => string | null;
  },
): string {
  let output = "";
  let cursor = 0;
  // Inside SVG/MathML, `<style>` text is parsed as markup rather than raw text.
  let foreignDepth = 0;
  while (cursor < html.length) {
    const nextTag = html.indexOf("<", cursor);
    if (nextTag === -1) {
      output += html.slice(cursor);
      break;
    }
    if (nextTag > cursor) output += html.slice(cursor, nextTag);

    if (html.startsWith("<!--", nextTag)) {
      const commentEnd = html.indexOf("-->", nextTag + 4);
      cursor = commentEnd === -1 ? html.length : commentEnd + 3;
      continue;
    }
    if (/^<!doctype\b/i.test(html.slice(nextTag, nextTag + 10))) {
      const end = findTagEnd(html, nextTag);
      output += "<!doctype html>";
      cursor = Math.min(end + 1, html.length);
      continue;
    }
    if (html[nextTag + 1] === "!" || html[nextTag + 1] === "?") {
      const end = findTagEnd(html, nextTag);
      cursor = Math.min(end + 1, html.length);
      continue;
    }
    if (html[nextTag + 1] === "/") {
      const end = findTagEnd(html, nextTag);
      const nameMatch = /^<\/\s*([a-zA-Z][\w:-]*)/.exec(html.slice(nextTag, end + 1));
      const name = nameMatch?.[1]?.toLowerCase() ?? "";
      if (FORBIDDEN_ELEMENTS[name] !== true && name !== "style") output += `</${name}>`;
      if ((name === "svg" || name === "math") && foreignDepth > 0) foreignDepth -= 1;
      cursor = Math.min(end + 1, html.length);
      continue;
    }
    if (!/^<[a-zA-Z]/.test(html.slice(nextTag, nextTag + 2))) {
      output += "<";
      cursor = nextTag + 1;
      continue;
    }

    const end = findTagEnd(html, nextTag);
    const rawTag = html.slice(nextTag + 1, end);
    const nameMatch = /^([a-zA-Z][\w:-]*)/.exec(rawTag);
    const name = nameMatch?.[1]?.toLowerCase() ?? "";
    const body = rawTag.slice(nameMatch?.[0]?.length ?? 0);
    const selfClosing = /\/\s*$/.test(body);
    cursor = Math.min(end + 1, html.length);

    if (name === "style") {
      // The browser ends raw text at `</style` followed by space, `/` or `>`.
      const closeMatch = /<\/style(?=[\s/>])/i.exec(html.slice(cursor));
      const cssEnd = closeMatch ? cursor + closeMatch.index : html.length;
      let css = sanitizeCss(
        html.slice(cursor, cssEnd),
        resources?.resolve,
        resources ? (path, condition) => resources.stylesheet(path, condition) ?? "" : undefined,
      );
      if (foreignDepth > 0) css = css.replace(/</g, "&lt;");
      output += `${rebuildStartTag("style", body)}${css}</style>`;
      cursor = closeMatch ? Math.min(findTagEnd(html, cssEnd) + 1, html.length) : html.length;
      continue;
    }
    if (name === "meta") {
      const attributes = parseAttributes(body);
      if (attributes.some((attribute) => attribute.name.toLowerCase() === "http-equiv")) {
        continue;
      }
      output += rebuildStartTag("meta", body);
      continue;
    }
    if (name === "link" && resources) {
      const attributes = parseAttributes(body);
      const get = (key: string) =>
        attributes.find((attribute) => attribute.name.toLowerCase() === key)?.value;
      const href = get("href");
      if (href && get("rel")?.toLowerCase().split(/\s+/).includes("stylesheet")) {
        const css = resources.stylesheet(href);
        if (css !== null) {
          const media = get("media");
          const sheet = media ? `@media ${sanitizeCss(media)}{${css}}` : css;
          output += `<style>${sheet.replace(/<\/style/gi, "<\\/style")}</style>`;
        }
      }
      continue;
    }
    const retargets =
      SVG_ANIMATION_ELEMENTS[name] === true &&
      parseAttributes(body).some(
        (attribute) =>
          attribute.name.toLowerCase() === "attributename" &&
          /href$/i.test((attribute.value ?? "").trim()),
      );
    if (FORBIDDEN_ELEMENTS[name] === true || retargets) {
      if (!selfClosing) cursor = skipElement(html, name, cursor);
      continue;
    }
    if ((name === "svg" || name === "math") && !selfClosing) foreignDepth += 1;
    output += rebuildStartTag(name, body, resources?.resolve);
    if (
      selfClosing &&
      !/^(?:area|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/.test(name)
    ) {
      output += `</${name}>`;
    }
  }

  const injected = `<meta http-equiv="Content-Security-Policy" content="${SCRAPE_PREVIEW_META_CSP}">${PREVIEW_SCROLL_STYLE}<meta name="referrer" content="no-referrer">`;
  if (/<head[^>]*>/i.test(output)) {
    return output.replace(/<head[^>]*>/i, (head) => `${head}${injected}`);
  }
  return `<head>${injected}</head>${output}`;
}
