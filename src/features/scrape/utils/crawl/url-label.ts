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
