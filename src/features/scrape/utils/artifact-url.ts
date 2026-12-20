/**
 * Owner-scoped artifact URL shared by result views. The browser authenticates
 * through its session cookie; no signed or public object URL is constructed.
 */
export function artifactUrl(
  scrapeId: string,
  artifactId: string,
  options: { download?: boolean } = {},
): string {
  const base = `/api/scrape/${encodeURIComponent(scrapeId)}/artifact/${encodeURIComponent(artifactId)}`;
  return options.download ? `${base}?download=1` : base;
}
