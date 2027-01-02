import { cssUrl, rewriteCss } from "~/features/scrape/utils/css-rewrite";

/** What a preview element may keep: CSS references, link targets and attributes. */
const DATA_URL = /^data:(?:image|font|audio|video)\//i;
const DATA_IMAGE_URL = /^data:image\//i;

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

export type PreviewResourceResolver = (value: string) => string | null;

export function sanitizeCss(
  css: string,
  resolve?: PreviewResourceResolver,
  importRule?: (value: string, condition: string) => string,
): string {
  return rewriteCss(css, {
    url: (value) => {
      const trimmed = resolve?.(value) ?? value.trim();
      return DATA_URL.test(trimmed) || trimmed.startsWith("#") ? cssUrl(trimmed) : "none";
    },
    importRule: importRule ?? (() => ""),
  }).replace(/expression\s*\(/gi, "(");
}

/**
 * Link targets that never load: a fragment of the document itself. A bare `#x`
 * would resolve against the parent URL inside `srcdoc` and load the app.
 */
function inertHref(value: string): string {
  const trimmed = value.trim();
  return `about:srcdoc${trimmed.startsWith("#") ? trimmed : "#crawlsel-inert"}`;
}

/** True when every `srcset` candidate is an embedded image. */
function isEmbeddedSrcset(value: string): boolean {
  let rest = value.replace(/^[\s,]+/, "");
  if (!rest) return false;
  while (rest) {
    const url = /^\S+/.exec(rest)?.[0] ?? "";
    rest = rest.slice(url.length);
    if (!DATA_IMAGE_URL.test(url)) return false;
    if (!url.endsWith(",")) rest = rest.replace(/^[^,]*/, "");
    rest = rest.replace(/^[\s,]+/, "");
  }
  return true;
}

function resolveSrcset(value: string, resolve: PreviewResourceResolver): string {
  let rest = value.replace(/^[\s,]+/, "");
  const candidates: string[] = [];
  while (rest) {
    const token = /^\S+/.exec(rest)?.[0] ?? "";
    rest = rest.slice(token.length);
    const separated = token.endsWith(",");
    const url = separated ? token.slice(0, -1) : token;
    const descriptor = separated ? "" : (/^[^,]*/.exec(rest)?.[0] ?? "");
    if (!separated) rest = rest.slice(descriptor.length);
    const embedded = resolve(url) ?? url;
    if (DATA_IMAGE_URL.test(embedded)) candidates.push(`${embedded}${descriptor}`);
    rest = rest.replace(/^[\s,]+/, "");
  }
  return candidates.join(", ");
}

interface ParsedAttribute {
  name: string;
  value: string | null;
}

export function parseAttributes(tagBody: string): ParsedAttribute[] {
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

function isAllowedAttribute(tagName: string, name: string, value: string | null): boolean {
  const lower = name.toLowerCase();
  if (lower.startsWith("on")) return false;
  if (
    lower === "srcdoc" ||
    lower === "ping" ||
    lower === "target" ||
    lower === "formtarget" ||
    lower === "formaction" ||
    lower === "imagesrcset" ||
    lower === "action" ||
    lower === "manifest"
  ) {
    return false;
  }
  if (lower === "srcset") return value !== null && isEmbeddedSrcset(value);
  if (lower === "href" || lower === "xlink:href") {
    const trimmed = (value ?? "").trim();
    if (tagName === "a" || tagName === "area") return value !== null;
    if ((tagName === "image" || tagName === "feimage") && DATA_IMAGE_URL.test(trimmed)) {
      return true;
    }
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

export function rebuildStartTag(
  tagName: string,
  body: string,
  resolve?: PreviewResourceResolver,
): string {
  const kept: string[] = [];
  for (const attribute of parseAttributes(body)) {
    const lower = attribute.name.toLowerCase();
    const resolved =
      attribute.value !== null && /^(src|poster|background|href|xlink:href)$/.test(lower)
        ? (resolve?.(attribute.value) ?? attribute.value)
        : attribute.value;
    const valueWithSrcset =
      lower === "srcset" && resolved !== null && resolve
        ? resolveSrcset(resolved, resolve)
        : resolved;
    if (!isAllowedAttribute(tagName, attribute.name, valueWithSrcset)) continue;
    if (valueWithSrcset === null) {
      kept.push(attribute.name);
      continue;
    }
    let value = valueWithSrcset;
    if (lower === "style") value = sanitizeCss(value, resolve);
    else if ((tagName === "a" || tagName === "area") && /(^|:)href$/.test(lower)) {
      value = inertHref(value);
    }
    kept.push(`${attribute.name}="${escapeAttribute(value)}"`);
  }
  return kept.length > 0 ? `<${tagName} ${kept.join(" ")}>` : `<${tagName}>`;
}
