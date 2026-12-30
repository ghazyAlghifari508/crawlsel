/** Provenance of a candidate seen only as browser traffic, never in the document. */
export const NETWORK_IMAGE_SOURCE = "network";

export interface TrackingEvidence {
  /** Requested URL followed by the final URL when a redirect was observed. */
  urls: readonly string[];
  sources: readonly string[];
  /** Intrinsic size measured from bytes or the DOM; null when unknown. */
  width: number | null;
  height: number | null;
  /** The markup itself sizes the element to at most one pixel. */
  declaredPixel?: boolean;
}

interface TrackingEndpoint {
  host: RegExp;
  path: RegExp;
}

/**
 * Collection endpoints of common analytics and advertising vendors. Host and
 * path are both required: the same vendors also serve real logos and media.
 */
const TRACKING_ENDPOINTS: readonly TrackingEndpoint[] = [
  {
    host: /(?:^|\.)(?:google\.[a-z]{2,3}(?:\.[a-z]{2})?|googleadservices\.com|doubleclick\.net)$/,
    path: /^\/(?:ccm\/collect|rmkt\/collect\/|pagead\/(?:1p-)?(?:user-list|conversion|viewthroughconversion|landing)\b|ads\/ga-audiences|ddm\/activity\/|gen_204|(?:[gjr]\/)?collect$)/,
  },
  {
    host: /(?:^|\.)(?:google-analytics\.com|analytics\.google\.com)$/,
    path: /^\/(?:(?:[gjr]\/)?collect$|(?:r\/)?__utm\.gif$)/,
  },
  { host: /^(?:www\.)?facebook\.com$/, path: /^\/tr\/?$/ },
  {
    host: /^px\d*\.ads\.linkedin\.com$/,
    path: /^\/(?:collect\/?$|attribution_trigger$|insight_tag_errors\.gif$)/,
  },
  { host: /^tr\d*\.snapchat\.com$/, path: /^\/(?:p|cm\/[a-z]+)$/ },
  { host: /^bat\.bing\.(?:com|net)$/, path: /^\/actionp?\/\d+$/ },
  { host: /^(?:c\.bing|c\.clarity)\.(?:com|ms)$/, path: /^\/c\.gif$/ },
  { host: /^(?:t\.co|analytics\.twitter\.com)$/, path: /^\/(?:\d+\/)?i\/adsct$/ },
  { host: /^ct\.pinterest\.com$/, path: /^\/(?:v3|user)\/?$/ },
  { host: /^alb\.reddit\.com$/, path: /^\/rp\.gif$/ },
  { host: /^track(?:-[a-z0-9]+)?\.hubspot\.com$/, path: /^\/__pt[a-z]\.gif$/ },
  { host: /^pixel\.wp\.com$/, path: /^\/[bg]\.gif$/ },
  { host: /^mc\.yandex\.(?:ru|com)$/, path: /^\/(?:watch|pixel)\/\d+/ },
];

const EVENT_PARAMS = ["event", "ev", "en", "event_name", "eventname"];
/** Standard analytics event names; no image URL needs one as an event value. */
const ANALYTICS_EVENT =
  /^(?:page_?view|page_?load|page_?visit|screen_?view|session_?start|first_?visit|user_?engagement|view_?content|impression)$/i;

const TELEMETRY_PATH =
  /(?:^|\/)(?:collect|beacon|pixel|track|tracker|tracking|telemetry|analytics|impression|event|events)(?:\.(?:gif|png))?(?=\/|$)/i;
const TELEMETRY_PARAMS: ReadonlySet<string> = new Set([
  "auid",
  "cid",
  "client_id",
  "dl",
  "fbclid",
  "gclid",
  "pid",
  "session_id",
  "sid",
  "tid",
  "tracking_id",
  "uid",
  "user_id",
  "visitor_id",
]);
const MIN_TELEMETRY_PARAMS = 2;

function parseUrl(raw: string): URL | null {
  try {
    const url = new URL(raw);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/** A known collection endpoint, or a request that names an analytics event. */
function hasTrackingPurpose(url: URL): boolean {
  if (
    TRACKING_ENDPOINTS.some(({ host, path }) => host.test(url.hostname) && path.test(url.pathname))
  ) {
    return true;
  }
  return EVENT_PARAMS.some((name) => ANALYTICS_EVENT.test(url.searchParams.get(name) ?? ""));
}

/** Weaker URL hints that only count next to a measured one-pixel body. */
function resemblesTelemetry(url: URL): boolean {
  if (!url.search) return false;
  if (TELEMETRY_PATH.test(url.pathname)) return true;
  const names = new Set([...url.searchParams.keys()].map((name) => name.toLowerCase()));
  return [...names].filter((name) => TELEMETRY_PARAMS.has(name)).length >= MIN_TELEMETRY_PARAMS;
}

/**
 * Confirms a tracking request from at least two independent signals. Neither a
 * vendor domain, a 1×1 size nor a suspicious URL is enough on its own, so an
 * ambiguous candidate always stays an image asset:
 *
 * - seen only as network traffic: tracking purpose, or 1×1 plus telemetry hints;
 * - referenced by the document: tracking purpose plus a one-pixel size;
 * - declared as a site icon: never excluded.
 */
export function isTrackingResource(evidence: TrackingEvidence): boolean {
  if (evidence.sources.length === 0 || evidence.sources.includes("icon")) return false;
  const urls = evidence.urls.flatMap((raw) => parseUrl(raw) ?? []);
  const measuredPixel = evidence.width === 1 && evidence.height === 1;
  const networkOnly = evidence.sources.every((source) => source === NETWORK_IMAGE_SOURCE);
  if (networkOnly) {
    return urls.some(hasTrackingPurpose) || (measuredPixel && urls.some(resemblesTelemetry));
  }
  return (measuredPixel || evidence.declaredPixel === true) && urls.some(hasTrackingPurpose);
}
