/**
 * Browser download filename derived from the captured domain and up to three
 * path segments, matching the verified reference naming interaction.
 */
export function safeScrapeFilename(
  domain: string,
  ext: string,
  sourceUrl?: string,
  suffix?: string,
): string {
  let base = domain.replace(/[^a-zA-Z0-9.-]/g, "-").toLowerCase() || "site";
  if (sourceUrl) {
    try {
      const parsed = new URL(sourceUrl);
      const segments = parsed.pathname.split("/").filter(Boolean);
      if (segments.length > 0) {
        const pathPart = segments
          .slice(0, 3)
          .join("-")
          .replace(/[^a-zA-Z0-9.-]/g, "-")
          .toLowerCase();
        if (pathPart) base = `${base}-${pathPart}`;
      }
    } catch {
      // Invalid URLs fall back to the domain-only filename.
    }
  }
  const combined = suffix ? `${base}-${suffix}` : base;
  const cleanedExt = ext.replace(/[^a-zA-Z0-9]/g, "") || "bin";
  return `${combined.slice(0, 120)}.${cleanedExt}`;
}
