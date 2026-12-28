/** Path shown for a crawled URL; the hostname stands in for the site root. */
export function crawlUrlPath(url: string): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname;
    return path === "/" || !path ? parsed.hostname : path;
  } catch {
    return url;
  }
}

/**
 * Compact label for a captured link or image reference: origin path without
 * query or hash, so tracking parameters are not repeated across the UI.
 */
export function crawlUrlReferenceLabel(url: string): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname || "/";
    return `${parsed.hostname}${path}`;
  } catch {
    return url;
  }
}
