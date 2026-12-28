import type { Page } from "playwright";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import type {
  ImageSkipCounts,
  RenderedImage,
  ScrapeImageSkipReason,
} from "~/features/scrape/utils/images/candidates";
import { ExtractionError } from "~/lib/errors";

export interface CollectPageImagesOptions {
  measureResolution: boolean;
  signal?: AbortSignal;
}

export interface PageImageDiscoveryResult {
  images: RenderedImage[];
  skipped: ImageSkipCounts;
}

interface DiscoveryLimits {
  domScanElements: number;
  imageCandidates: number;
  imageDataUrlMaxChars: number;
  pseudoScanElements: number;
}

const BROWSER_DISCONNECT_PATTERN =
  /target (?:page, context or browser )?has been closed|browser (?:has been )?closed|connection closed|session closed/i;

function abortCheck(signal?: AbortSignal): void {
  if (signal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
}

/**
 * Runs inside the rendered page; must stay strictly self-contained because
 * Playwright serializes its source. Discovers `<img>`, selected `<picture>` /
 * `srcset`, deferred lazy attributes, CSS `background-image` / `image-set()`
 * (plus bounded `::before`/`::after`), SVG `<image>`, `<video poster>`,
 * `<input type="image">`, and icon `<link>` across document and open shadow
 * roots without expanding unselected responsive variants.
 */
function discoverImagesInPage(input: {
  measure: boolean;
  limits: DiscoveryLimits;
}): PageImageDiscoveryResult {
  const { measure, limits } = input;
  const result: RenderedImage[] = [];
  const seen = new Set<string>();
  const uniqueUrls = new Set<string>();
  const skipped: Record<string, number> = {};
  const skip = (reason: ScrapeImageSkipReason) => {
    skipped[reason] = (skipped[reason] ?? 0) + 1;
  };
  const dataImagePrefix =
    /^data:image\/(?:png|jpeg|jpg|pjpeg|gif|webp|avif|svg\+xml|x-icon|vnd\.microsoft\.icon|ico)(?:[;,]|$)/i;
  const resolveKey = (raw: string): { url: string } | { skip: ScrapeImageSkipReason } | null => {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("#") || /^%23/i.test(trimmed)) return null;
    if (/^blob:/i.test(trimmed)) return { skip: "blob-url" };
    if (/^data:/i.test(trimmed)) {
      if (!dataImagePrefix.test(trimmed)) return { skip: "unsupported-scheme" };
      if (trimmed.length > limits.imageDataUrlMaxChars) return { skip: "data-url-invalid" };
      return { url: trimmed };
    }
    try {
      const parsed = new URL(trimmed, document.baseURI);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
        return { skip: "unsupported-scheme" };
      if (parsed.username || parsed.password) return { skip: "disallowed-url" };
      if (/^%23/i.test(parsed.pathname.split("/").pop() ?? "")) return null;
      parsed.hash = "";
      return { url: parsed.href };
    } catch {
      return { skip: "invalid-url" };
    }
  };

  const add = (
    raw: string,
    source: string,
    alt: string | null = null,
    width: number | null = null,
    height: number | null = null,
  ): string | null => {
    const resolved = resolveKey(raw);
    if (!resolved) return null;
    if ("skip" in resolved) {
      skip(resolved.skip);
      return null;
    }
    const { url } = resolved;
    if (uniqueUrls.size >= limits.imageCandidates && !uniqueUrls.has(url)) {
      skip("candidate-limit");
      return null;
    }
    const key = `${url}:${source}`;
    if (seen.has(key)) return url;
    uniqueUrls.add(url);
    seen.add(key);
    result.push({ url, source, alt, width, height });
    return url;
  };

  const parseSrcset = (value: string): Array<{ url: string; score: number }> => {
    const trimmed = value.trim();
    if (!trimmed) return [];
    const entries: Array<{ url: string; score: number }> = [];
    let i = 0;
    while (i < trimmed.length) {
      while (i < trimmed.length && (trimmed[i] === "," || /\s/.test(trimmed[i] ?? ""))) i += 1;
      if (i >= trimmed.length) break;
      const start = i;
      const isData = trimmed.slice(i, i + 5).toLowerCase() === "data:";
      while (i < trimmed.length && !/\s/.test(trimmed[i] ?? "")) {
        if (
          !isData &&
          trimmed[i] === "," &&
          (i + 1 >= trimmed.length || /\s/.test(trimmed[i + 1] ?? ""))
        ) {
          break;
        }
        i += 1;
      }
      const rawUrl = trimmed.slice(start, i);
      const url = rawUrl.replace(/,+$/, "");
      let desc = "";
      if (!rawUrl.endsWith(",")) {
        while (i < trimmed.length && /\s/.test(trimmed[i] ?? "")) i += 1;
        const dStart = i;
        while (i < trimmed.length && trimmed[i] !== ",") i += 1;
        desc = trimmed.slice(dStart, i).trim();
      }
      if (i < trimmed.length && trimmed[i] === ",") i += 1;
      if (!url) continue;
      const w = /^(\d+)w$/i.exec(desc);
      const x = /^(\d+(?:\.\d+)?)x$/i.exec(desc);
      const score = w?.[1]
        ? Number.parseInt(w[1], 10)
        : x?.[1]
          ? Number.parseFloat(x[1]) * 1000
          : 0;
      entries.push({ url, score });
    }
    return entries;
  };

  const pickBest = (entries: Array<{ url: string; score: number }>) => {
    let best = entries[0] ?? null;
    for (let i = 1; i < entries.length; i += 1) {
      const entry = entries[i];
      if (entry && best && entry.score > best.score) best = entry;
    }
    return best;
  };

  const extractCssUrls = (css: string): string[] => {
    if (!css || css === "none") return [];
    const found: string[] = [];
    const readQuoted = (text: string, idx: number) => {
      const q = text[idx] ?? "";
      let value = "";
      let i = idx + 1;
      while (i < text.length) {
        const ch = text[i] ?? "";
        if (ch === "\\" && i + 1 < text.length) {
          value += text[i + 1] ?? "";
          i += 2;
          continue;
        }
        if (ch === q) return { value, next: i + 1 };
        value += ch;
        i += 1;
      }
      return { value, next: i };
    };
    const readFnArgs = (text: string, openIdx: number) => {
      let depth = 1;
      let i = openIdx + 1;
      while (i < text.length && depth > 0) {
        const ch = text[i] ?? "";
        if (ch === '"' || ch === "'") i = readQuoted(text, i).next;
        else {
          if (ch === "(") depth += 1;
          else if (ch === ")") depth -= 1;
          i += 1;
        }
      }
      return { body: text.slice(openIdx + 1, Math.max(openIdx + 1, i - 1)), next: i };
    };
    const readUrlArg = (body: string) => {
      const t = body.trim();
      if (!t) return "";
      return t[0] === '"' || t[0] === "'" ? readQuoted(t, 0).value : t.replace(/\\(.)/g, "$1");
    };
    const readFirstImageSetUrl = (body: string): string | null => {
      let j = 0;
      while (j < body.length) {
        if (/^url\(/i.test(body.slice(j))) {
          const uArgs = readFnArgs(body, j + 3);
          const u = readUrlArg(uArgs.body);
          if (u) return u;
          j = uArgs.next;
        } else if (body[j] === '"' || body[j] === "'") {
          const q = readQuoted(body, j);
          if (q.value) return q.value;
          j = q.next;
        } else j += 1;
      }
      return null;
    };
    let i = 0;
    while (i < css.length) {
      const fn = /^([a-zA-Z_-][a-zA-Z0-9_-]*)\(/.exec(css.slice(i));
      if (fn?.[1]) {
        const name = fn[1].toLowerCase();
        const args = readFnArgs(css, i + fn[1].length);
        if (name === "url") {
          const url = readUrlArg(args.body);
          if (url) found.push(url);
        } else if (name === "image-set" || name === "-webkit-image-set") {
          const url = readFirstImageSetUrl(args.body);
          if (url) found.push(url);
        }
        i = args.next;
      } else i = css[i] === '"' || css[i] === "'" ? readQuoted(css, i).next : i + 1;
    }
    return found;
  };

  const matchUrl = (entries: Array<{ url: string; score: number }>, target: string) =>
    entries.some((entry) => {
      const k = resolveKey(entry.url);
      return k && "url" in k && k.url === target;
    });

  const skipStyle = new Set([
    "SCRIPT",
    "STYLE",
    "META",
    "NOSCRIPT",
    "TEMPLATE",
    "TITLE",
    "BR",
    "HR",
  ]);
  const roots: Array<Document | ShadowRoot> = [document];
  let scanned = 0;
  let pseudoScanned = 0;
  const mediaMatches = (media: string | null) => {
    if (!media) return true;
    try {
      return window.matchMedia(media).matches;
    } catch {
      return false;
    }
  };

  for (const root of roots) {
    for (const element of root.querySelectorAll("*")) {
      if (scanned >= limits.domScanElements) break;
      scanned += 1;
      if (element.shadowRoot) roots.push(element.shadowRoot);

      if (element instanceof HTMLImageElement) {
        const alt = element.alt ? element.alt.slice(0, 500) : null;
        const selectedRaw = element.currentSrc || element.getAttribute("src") || "";
        const natW =
          measure && element.complete && element.naturalWidth > 0 ? element.naturalWidth : null;
        const natH =
          measure && element.complete && element.naturalHeight > 0 ? element.naturalHeight : null;
        const selectedUrl = selectedRaw ? add(selectedRaw, "img", alt, natW, natH) : null;
        const ownSrcset = parseSrcset(element.getAttribute("srcset") ?? "");
        const picSources =
          element.parentElement?.localName === "picture"
            ? Array.from(element.parentElement.querySelectorAll(":scope > source"))
            : [];
        const picEntries = picSources.flatMap((source) =>
          mediaMatches(source.getAttribute("media"))
            ? parseSrcset(source.getAttribute("srcset") ?? "")
            : [],
        );
        if (selectedUrl) {
          if (matchUrl(ownSrcset, selectedUrl)) add(selectedUrl, "srcset", alt);
          if (matchUrl(picEntries, selectedUrl)) add(selectedUrl, "picture", alt);
        } else {
          const bestPic = pickBest(picEntries);
          const bestOwn = pickBest(ownSrcset);
          if (bestPic) add(bestPic.url, "picture", alt);
          else if (bestOwn) add(bestOwn.url, "srcset", alt);
        }
        for (const attr of ["data-src", "data-original", "data-lazy-src"]) {
          const value = element.getAttribute(attr);
          if (value) add(value, attr, alt);
        }
        for (const attr of ["data-srcset", "data-lazy-srcset"]) {
          const best = pickBest(parseSrcset(element.getAttribute(attr) ?? ""));
          if (best) add(best.url, "srcset", alt);
        }
      } else if (element instanceof HTMLLinkElement && /icon/i.test(element.rel)) {
        add(element.getAttribute("href") || "", "icon");
      } else if (element instanceof HTMLVideoElement) {
        const poster = element.getAttribute("poster");
        if (poster) add(poster, "video-poster");
      } else if (element instanceof HTMLInputElement && element.type.toLowerCase() === "image") {
        const src = element.getAttribute("src");
        if (src) add(src, "input-image");
      } else if (element.localName === "image" || element.localName === "feimage") {
        const href = element.getAttribute("href") || element.getAttribute("xlink:href") || "";
        if (href) add(href, "svg-image");
      } else if (element.hasAttribute("data-srcset") || element.hasAttribute("data-lazy-srcset")) {
        for (const attr of ["data-srcset", "data-lazy-srcset"]) {
          const best = pickBest(parseSrcset(element.getAttribute(attr) ?? ""));
          if (best) add(best.url, "srcset");
        }
      }

      if (!skipStyle.has(element.tagName.toUpperCase())) {
        for (const cssUrl of extractCssUrls(getComputedStyle(element).backgroundImage)) {
          add(cssUrl, "background");
        }
        if (pseudoScanned < limits.pseudoScanElements) {
          pseudoScanned += 1;
          for (const pseudo of ["::before", "::after"]) {
            const pStyle = getComputedStyle(element, pseudo);
            if (pStyle.content && pStyle.content !== "none") {
              for (const cssUrl of extractCssUrls(pStyle.backgroundImage)) {
                add(cssUrl, "background");
              }
            }
          }
        }
      }
    }
    if (scanned >= limits.domScanElements) break;
  }

  return { images: result, skipped: skipped as ImageSkipCounts };
}

/**
 * Bounded image discovery on the current rendered page. Returns normalized
 * candidate URLs with provenance, optional DOM natural dimensions, and counts
 * of candidates skipped during discovery. Intrinsic dimensions are read from
 * downloaded bytes instead of issuing 50 extra browser image probes.
 */
export async function collectPageImagesDetailed(
  page: Page,
  options: CollectPageImagesOptions,
): Promise<PageImageDiscoveryResult> {
  abortCheck(options.signal);
  const limits: DiscoveryLimits = {
    domScanElements: SCRAPE_LIMITS.domScanElements,
    imageCandidates: SCRAPE_LIMITS.imageCandidates,
    imageDataUrlMaxChars: Math.ceil((SCRAPE_LIMITS.imageDataUrlMaxBytes * 4) / 3) + 256,
    pseudoScanElements: 1_000,
  };
  let discovered: PageImageDiscoveryResult;
  try {
    discovered = await page.evaluate(discoverImagesInPage, {
      measure: options.measureResolution,
      limits,
    });
  } catch (error) {
    abortCheck(options.signal);
    const disconnected =
      page.isClosed() || (error instanceof Error && BROWSER_DISCONNECT_PATTERN.test(error.message));
    throw new ExtractionError(
      "CAPTURE_FAILED",
      disconnected
        ? "The browser disconnected during image discovery."
        : "Image discovery could not be completed.",
      {
        cause: error,
        failureReason: disconnected ? "browser-disconnect" : "image-discovery",
      },
    );
  }
  abortCheck(options.signal);
  if (!discovered || !Array.isArray(discovered.images)) {
    throw new ExtractionError(
      "CAPTURE_FAILED",
      "Image discovery returned an invalid candidate list.",
      { failureReason: "image-discovery" },
    );
  }
  return { images: discovered.images, skipped: discovered.skipped ?? {} };
}
