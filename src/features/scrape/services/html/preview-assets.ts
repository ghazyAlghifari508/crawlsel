import { type CapturedResources, resourceKey } from "~/features/scrape/services/capture/resources";
import { SCRAPE_PREVIEW_LIMITS } from "~/features/scrape/types/limits";
import type { FetchedAsset } from "~/lib/fetch-html";

/** Media type from the file signature; a mislabeled error page is never embedded. */
function visualMediaType(asset: FetchedAsset): string | null {
  const head = asset.body.toString("latin1", 0, 12);
  if (head.startsWith("wOF2")) return "font/woff2";
  if (head.startsWith("wOFF")) return "font/woff";
  if (head.startsWith("OTTO")) return "font/otf";
  if (head.startsWith("\u0000\u0001\u0000\u0000") || head.startsWith("true")) return "font/ttf";
  if (head.startsWith("\u0089PNG")) return "image/png";
  if (head.startsWith("\u00ff\u00d8\u00ff")) return "image/jpeg";
  if (head.startsWith("GIF8")) return "image/gif";
  if (head.startsWith("RIFF") && head.endsWith("WEBP")) return "image/webp";
  if (head.slice(4, 8) === "ftyp" && /avi[fs]/.test(head.slice(8))) return "image/avif";
  if (head.startsWith("\u0000\u0000\u0001\u0000")) return "image/x-icon";
  const declared = (asset.contentType.split(";")[0] ?? "").trim().toLowerCase();
  if (declared === "image/svg+xml") {
    return /^\s*(?:\ufeff)?</.test(asset.body.toString("utf8", 0, 256)) ? declared : null;
  }
  return declared.startsWith("font/") ? declared : null;
}

export interface AssetCounts {
  embedded: number;
  /** Not captured: never loaded, blocked, or failed. */
  missing: number;
  /** Captured but over a per-resource or total budget, or not embeddable. */
  omitted: number;
}

/**
 * Turns captured responses into `data:` URLs within the preview budget. Each
 * resource is encoded once; every occurrence counts against the budget.
 */
export class PreviewAssets {
  readonly counts: AssetCounts = { embedded: 0, missing: 0, omitted: 0 };
  private readonly encoded = new Map<string, string | null>();

  constructor(
    private readonly resources: CapturedResources,
    private remaining: number,
  ) {}

  /** Reserves output bytes for document and stylesheet text. */
  reserve(bytes: number): boolean {
    if (bytes > this.remaining) return false;
    this.remaining -= bytes;
    return true;
  }

  text(url: string): string | null {
    const asset = this.resources.get(resourceKey(url));
    return asset ? asset.body.toString("utf8").replace(/^\ufeff/, "") : null;
  }

  dataUrl(url: string): string | null {
    const key = resourceKey(url);
    const asset = this.resources.get(key);
    if (!asset) {
      this.counts.missing += 1;
      return null;
    }
    let data = this.encoded.get(key);
    if (data === undefined) {
      data = encode(asset);
      this.encoded.set(key, data);
    }
    if (data === null || !this.reserve(data.length)) {
      this.counts.omitted += 1;
      return null;
    }
    this.counts.embedded += 1;
    return `${data}${url.slice(key.length)}`;
  }
}

function encode(asset: FetchedAsset): string | null {
  const type = visualMediaType(asset);
  if (!type) return null;
  const limit = type.startsWith("font/")
    ? SCRAPE_PREVIEW_LIMITS.fontBytes
    : SCRAPE_PREVIEW_LIMITS.imageBytes;
  return asset.body.length > limit ? null : `data:${type};base64,${asset.body.toString("base64")}`;
}
