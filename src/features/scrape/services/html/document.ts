import { type CapturedResources, resourceKey } from "~/features/scrape/services/capture/resources";
import {
  SCRAPE_ARTIFACT_LIMITS,
  SCRAPE_CSS_LIMITS,
  SCRAPE_DESKTOP_WIDTH,
} from "~/features/scrape/types/limits";
import { cssUrl, resolveResourceUrl, rewriteCss } from "~/features/scrape/utils/css-rewrite";
import { type FetchAssetOptions, type FetchedAsset, fetchAsset } from "~/lib/fetch-html";

export type CssFetcher = (url: string, options?: FetchAssetOptions) => Promise<FetchedAsset>;

export interface InlineStylesOptions {
  fetchCss?: CssFetcher;
  signal?: AbortSignal;
  maxStylesheets?: number;
  maxCssBytes?: number;
  /** Stylesheets already downloaded by the capture browser. */
  resources?: CapturedResources;
}

export type PrepareHtmlDocumentOptions = InlineStylesOptions;

function htmlAttr(tag: string, name: string): string {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*("[^"]*"|'[^']*'|[^\\s>]+)`, "i"));
  if (!match) return "";
  const value = match[1];
  return (value?.[0] === '"' || value?.[0] === "'" ? value.slice(1, -1) : (value ?? "")).replace(
    /&(amp|#38|#x26);/gi,
    "&",
  );
}

function escapeHtmlAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
  copy: "\u00a9",
  reg: "\u00ae",
  trade: "\u2122",
  hellip: "\u2026",
  ndash: "\u2013",
  mdash: "\u2014",
  laquo: "\u00ab",
  raquo: "\u00bb",
  ldquo: "\u201c",
  rdquo: "\u201d",
  lsquo: "\u2018",
  rsquo: "\u2019",
};

export function decodeHtmlEntities(value: string): string {
  return value.replace(/&(#\d+|#x[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);/g, (match, body: string) => {
    if (body[0] === "#") {
      const code =
        body[1] === "x" || body[1] === "X"
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
      if (
        Number.isFinite(code) &&
        code > 0 &&
        code <= 0x10ffff &&
        !(code >= 0xd800 && code <= 0xdfff)
      ) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return match;
        }
      }
      return match;
    }
    return NAMED_HTML_ENTITIES[body] ?? match;
  });
}

export function extractPageTitle(html: string): string | null {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title\s*>/i);
  if (!match) return null;
  const title = decodeHtmlEntities((match[1] ?? "").replace(/<[^>]+>/g, ""))
    .replace(/\s+/g, " ")
    .trim();
  return title.length > 0 ? title.slice(0, 300) : null;
}

export function normalizePageTitle(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const normalized = decodeHtmlEntities(value).replace(/\s+/g, " ").trim();
  return normalized.length > 0 ? normalized.slice(0, 300) : null;
}

export interface StylesheetLink {
  href: string;
  media: string;
  /** Offset right after the `<link>` tag. */
  end: number;
}

// Comments and raw-text elements are consumed first, so a `<link>` written
// inside a script string is never treated as markup.
const MARKUP_OR_LINK =
  /<!--[\s\S]*?-->|<(script|style|noscript|template|textarea|title)\b[^>]*>[\s\S]*?<\/\1\s*>|<link\b[^>]*>/gi;

export function stylesheetLinks(
  html: string,
  pageUrl: string,
  maxStylesheets: number = SCRAPE_CSS_LIMITS.stylesheets,
): StylesheetLink[] {
  const links: StylesheetLink[] = [];
  for (const match of html.matchAll(MARKUP_OR_LINK)) {
    const tag = match[0];
    if (!/^<link/i.test(tag)) continue;
    const rel = htmlAttr(tag, "rel");
    if (!/(?:^|\s)stylesheet(?:\s|$)/i.test(rel) || /(?:^|\s)alternate(?:\s|$)/i.test(rel)) {
      continue;
    }
    if (/\sdisabled(?=[\s=/>])/i.test(tag)) continue;
    try {
      const href = htmlAttr(tag, "href");
      if (!href) continue;
      links.push({
        href: new URL(href, pageUrl).href,
        media: htmlAttr(tag, "media"),
        end: match.index + tag.length,
      });
    } catch {
      // Unresolvable stylesheet URLs are skipped.
    }
    if (links.length >= maxStylesheets) break;
  }
  return links;
}

function absolutizeCss(css: string, base: string): string {
  return rewriteCss(css, {
    url: (value) => cssUrl(resolveResourceUrl(value, base) ?? value),
    importRule: (value, condition) =>
      `@import ${cssUrl(resolveResourceUrl(value, base) ?? value)}${condition ? ` ${condition}` : ""};`,
  });
}

/**
 * Inlines each external stylesheet right after its `<link>`, so cascade order
 * and `media` are preserved and the original reference stays.
 */
export async function inlineStyles(
  html: string,
  pageUrl: string,
  options: InlineStylesOptions = {},
): Promise<string> {
  const maxCssBytes = options.maxCssBytes ?? SCRAPE_CSS_LIMITS.stylesheetBytes;
  const fetcher: CssFetcher =
    options.fetchCss ?? ((url, fetchOptions) => fetchAsset(url, 0, fetchOptions));
  const links = stylesheetLinks(html, pageUrl, options.maxStylesheets);
  // Concurrency of the few uncaptured fetches is capped by the transport agent.
  const sheets = await Promise.all(
    links.map(async ({ href }) => {
      try {
        if (options.signal?.aborted) return null;
        const asset =
          options.resources?.get(resourceKey(href)) ??
          (await fetcher(href, {
            ...(options.signal ? { signal: options.signal } : {}),
            maxBytes: maxCssBytes,
          }));
        if (asset.status < 200 || asset.status >= 300) return null;
        if (!/text\/css/i.test(asset.contentType) || asset.body.length > maxCssBytes) return null;
        return absolutizeCss(asset.body.toString("utf8"), asset.finalUrl || href).replace(
          /<\/style/gi,
          "<\\/style",
        );
      } catch {
        // A stylesheet outside the allowed transport or policy is not inlined;
        // the original reference stays in the document as an honest limitation.
        return null;
      }
    }),
  );
  // The export must stay within its artifact limit, so later sheets yield.
  let remaining = Math.min(
    SCRAPE_CSS_LIMITS.totalBytes,
    SCRAPE_ARTIFACT_LIMITS.html - Buffer.byteLength(html),
  );
  let output = "";
  let cursor = 0;
  for (const [index, { href, media, end }] of links.entries()) {
    const css = sheets[index];
    if (css === null || css === undefined) continue;
    const bytes = Buffer.byteLength(css);
    if (bytes > remaining) continue;
    remaining -= bytes;
    const mediaAttribute = media ? ` media="${escapeHtmlAttribute(media)}"` : "";
    output += `${html.slice(cursor, end)}<style data-crawlsel-inline="${escapeHtmlAttribute(href)}"${mediaAttribute}>${css}</style>`;
    cursor = end;
  }
  return cursor === 0 ? html : output + html.slice(cursor);
}

export function forceDesktopViewport(html: string): string {
  const tag = `<meta name="viewport" content="width=${SCRAPE_DESKTOP_WIDTH}">`;
  if (/<meta\b[^>]*name=["']viewport["'][^>]*>/i.test(html)) {
    return html.replace(/<meta\b[^>]*name=["']viewport["'][^>]*>/i, tag);
  }
  return /<head[^>]*>/i.test(html)
    ? html.replace(/<head[^>]*>/i, (match) => `${match}${tag}`)
    : `${tag}${html}`;
}

export function withBaseHref(html: string, pageUrl: string): string {
  const tag = `<base href="${escapeHtmlAttribute(new URL(pageUrl).href)}">`;
  if (/<base\b[^>]*>/i.test(html)) return html.replace(/<base\b[^>]*>/i, tag);
  return /<head[^>]*>/i.test(html)
    ? html.replace(/<head[^>]*>/i, (match) => `${match}${tag}`)
    : `${tag}${html}`;
}

export async function prepareHtmlDocument(
  html: string,
  finalUrl: string,
  options: PrepareHtmlDocumentOptions = {},
): Promise<string> {
  const inlined = await inlineStyles(html, finalUrl, options);
  return withBaseHref(forceDesktopViewport(inlined), finalUrl);
}
