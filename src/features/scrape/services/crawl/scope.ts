/**
 * Authorized crawl scope: same public HTTP(S) host and port as the seed, plus
 * explicitly permitted subdomains. Credentials and unsupported schemes never
 * qualify, and redirect destinations are checked with the same predicate.
 */
export function isCrawlScope(target: string, seed: string, subdomains: boolean): boolean {
  try {
    const url = new URL(target);
    const root = new URL(seed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    if (url.username || url.password) return false;
    if (url.port !== root.port) return false;
    return (
      url.hostname === root.hostname || (subdomains && url.hostname.endsWith(`.${root.hostname}`))
    );
  } catch {
    return false;
  }
}
