import type { FetchedAsset } from "~/lib/fetch-html";

/** Visual subresources the capture browser actually loaded, keyed by request URL. */
export type CapturedResources = Map<string, FetchedAsset>;

const VISUAL_RESOURCE_TYPES: Record<string, true> = { stylesheet: true, font: true, image: true };
/** SVG sprites and some fonts arrive with another resource type. */
const VISUAL_CONTENT_TYPE = /^(?:text\/css|font\/|image\/|application\/(?:x-)?font)/i;

export function resourceKey(url: string): string {
  const hash = url.indexOf("#");
  return hash === -1 ? url : url.slice(0, hash);
}

/**
 * Keeps a successful visual response for reuse. Buffers are already bounded by
 * the capture byte budget, so this holds no extra copies.
 */
export function recordResource(
  resources: CapturedResources,
  url: string,
  resourceType: string,
  asset: FetchedAsset,
): void {
  if (asset.status < 200 || asset.status >= 300) return;
  if (!VISUAL_RESOURCE_TYPES[resourceType] && !VISUAL_CONTENT_TYPE.test(asset.contentType)) return;
  resources.set(resourceKey(url), asset);
}
