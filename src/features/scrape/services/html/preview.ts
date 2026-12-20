import { SCRAPE_PREVIEW_META_CSP } from "~/lib/security-headers";

/**
 * Safe visual-preview preparation.
 *
 * The preview document is untrusted page markup reduced to a self-contained,
 * script-free static snapshot: active elements are removed, event handlers and
 * navigation attributes are stripped, remote resources are dropped, CSS is
 * restricted to embedded data URLs, and a restrictive CSP is embedded. The
 * runtime additionally frames this document with an empty `sandbox` attribute.
 */

const PREVIEW_SCROLL_STYLE =
  "<style data-crawlsel-preview>html,body{overflow-y:auto!important;height:auto!important;max-height:none!important;overscroll-behavior-y:auto!important}</style>";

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
};

const VOID_OR_RAW_REMOVED: Record<string, true> = {
  base: true,
  link: true,
  frame: true,
  embed: true,
};

const DATA_URL = /^data:(?:image|font|audio|video)\//i;

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function decodeEntities(value: string): string {
  return value
    .replace(/&quot;|&#0*34;|&#x0*22;/gi, '"')
    .replace(/&apos;|&#0*39;|&#x0*27;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&(amp|#38|#x26);/gi, "&");
}

function sanitizeCss(css: string): string {
  return css
    .replace(/@import\s+(?:url\([^)]*\)|['"][^'"]*['"])[^;]*;?/gi, "")
    .replace(/expression\s*\(/gi, "(")
    .replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (match, _quote: string, url: string) => {
      return DATA_URL.test(url.trim()) ? match : "none";
    });
}

interface ParsedAttribute {
  name: string;
  value: string | null;
}

function parseAttributes(tagBody: string): ParsedAttribute[] {
  const attributes: ParsedAttribute[] = [];
  let cursor = 0;
  while (cursor < tagBody.length) {
    while (cursor < tagBody.length && /\s/.test(tagBody[cursor] ?? "")) cursor += 1;
    if (cursor >= tagBody.length) break;
    if (tagBody[cursor] === "/") {
      cursor += 1;
      continue;
    }
    const nameStart = cursor;
    while (cursor < tagBody.length && !/[\s=/>]/.test(tagBody[cursor] ?? "")) {
      cursor += 1;
    }
    const name = tagBody.slice(nameStart, cursor);
    if (!name) {
      cursor += 1;
      continue;
    }
    while (cursor < tagBody.length && /\s/.test(tagBody[cursor] ?? "")) cursor += 1;
    if (tagBody[cursor] !== "=") {
      attributes.push({ name, value: null });
      continue;
    }
    cursor += 1;
    while (cursor < tagBody.length && /\s/.test(tagBody[cursor] ?? "")) cursor += 1;
    const quote = tagBody[cursor];
    if (quote === '"' || quote === "'") {
      cursor += 1;
      const valueStart = cursor;
      while (cursor < tagBody.length && tagBody[cursor] !== quote) cursor += 1;
      attributes.push({ name, value: decodeEntities(tagBody.slice(valueStart, cursor)) });
      cursor += 1;
    } else {
      const valueStart = cursor;
      while (cursor < tagBody.length && !/[\s>]/.test(tagBody[cursor] ?? "")) cursor += 1;
      attributes.push({ name, value: decodeEntities(tagBody.slice(valueStart, cursor)) });
    }
  }
  return attributes;
}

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

function isAllowedAttribute(tagName: string, name: string, value: string | null): boolean {
  const lower = name.toLowerCase();
  if (lower.startsWith("on")) return false;
  if (
    lower === "srcdoc" ||
    lower === "ping" ||
    lower === "target" ||
    lower === "formtarget" ||
    lower === "formaction" ||
    lower === "srcset" ||
    lower === "imagesrcset" ||
    lower === "action" ||
    lower === "manifest"
  ) {
    return false;
  }
  if (lower === "href" || lower === "xlink:href") {
    const trimmed = (value ?? "").trim();
    return trimmed.startsWith("#");
  }
  if (
    lower === "src" ||
    lower === "poster" ||
    lower === "data" ||
    lower === "background" ||
    lower === "lowsrc" ||
    lower === "dynsrc"
  ) {
    return value !== null && DATA_URL.test(value.trim());
  }
  if (lower === "style") return value !== null;
  if (tagName === "meta" && lower === "http-equiv") return false;
  return true;
}

function rebuildStartTag(tagName: string, body: string): string {
  const kept: string[] = [];
  for (const attribute of parseAttributes(body)) {
    if (!isAllowedAttribute(tagName, attribute.name, attribute.value)) continue;
    if (attribute.value === null) {
      kept.push(attribute.name);
      continue;
    }
    const value =
      attribute.name.toLowerCase() === "style" ? sanitizeCss(attribute.value) : attribute.value;
    kept.push(`${attribute.name}="${escapeAttribute(value)}"`);
  }
  return kept.length > 0 ? `<${tagName} ${kept.join(" ")}>` : `<${tagName}>`;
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
export function sanitizePreviewHtml(html: string): string {
  let output = "";
  let cursor = 0;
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
      const closeMatch = /<\/style\s*>/i.exec(html.slice(cursor));
      const cssEnd = closeMatch ? cursor + closeMatch.index : html.length;
      const css = sanitizeCss(html.slice(cursor, cssEnd));
      output += `${rebuildStartTag("style", body)}${css}</style>`;
      cursor = closeMatch ? cssEnd + closeMatch[0].length : html.length;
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
    if (FORBIDDEN_ELEMENTS[name] === true) {
      if (!selfClosing) cursor = skipElement(html, name, cursor);
      continue;
    }
    output += rebuildStartTag(name, body);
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
