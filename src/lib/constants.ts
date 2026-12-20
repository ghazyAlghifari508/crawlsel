// Shared HTTP fetch transport policy. Transport limits live with the transport
// so crawl, capture, and asset retrieval cannot drift apart.
export const FETCH_BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
export const FETCH_TIMEOUT_MS = 25_000;
export const FETCH_MAX_HTML_BYTES = 5_000_000;
export const FETCH_MAX_ASSET_BYTES = 15_000_000;
export const FETCH_MAX_REDIRECTS = 3;
export const FETCH_MAX_CONCURRENT_CONNECTIONS = 32;

export const RATE_LIMIT_WINDOW_MS = 60_000;
export const RATE_LIMITS = {
  general: 60,
} as const;

export const ROBOTS_USER_AGENT_TOKEN = "crawlsel";
export const ROBOTS_MAX_BYTES = 512_000;
