import type { BrowserContext, Route, WebSocketRoute } from "playwright";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import { type FetchAssetOptions, type FetchedAsset, fetchAsset } from "~/lib/fetch-html";
import { isBlockedRequestUrl } from "~/lib/url-validator";

const DEFAULT_BLOCKED_RESOURCE_TYPES: ReadonlySet<string> = new Set(["media"]);
const ALLOWED_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD"]);

/**
 * The worker runs through tsx, whose esbuild `keepNames` transform wraps named
 * inner functions of serialized page functions in `__name(...)`. Without this
 * helper those functions throw in the page, including the policy block below.
 */
const KEEP_NAMES_HELPER = "globalThis.__name ??= (target) => target;";

export type ResourceFetcher = (
  url: string,
  redirects?: number,
  options?: FetchAssetOptions,
) => Promise<FetchedAsset>;

export interface GuardedContextOptions {
  signal?: AbortSignal;
  maxRequests?: number;
  maxBytes?: number;
  blockedResourceTypes?: ReadonlySet<string>;
  fetcher?: ResourceFetcher;
  /**
   * Destination policy for every browser subrequest. Production wiring passes
   * `isBlockedRequestUrl` so Chromium never resolves the target itself; tests
   * supply an explicit fixture-only policy.
   */
  isBlocked?: (url: string) => Promise<boolean>;
  /** Observes every fulfilled response, so later steps can reuse its bytes. */
  onAsset?: (url: string, resourceType: string, asset: FetchedAsset) => void;
}

export interface GuardedContextStats {
  requests: number;
  bytes: number;
  assetFailures: number;
  blockedRequests: number;
}

export interface GuardedContext {
  context: BrowserContext;
  stats: GuardedContextStats;
  dispose(): Promise<void>;
}

function isFetchableScheme(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Hardens an already-created isolated context: every request is fulfilled from
 * the Node transport, so Chromium never dials a target itself and the same
 * IP/redirect/size restrictions apply to local and remote browsers.
 */
export async function guardBrowserContext(
  context: BrowserContext,
  options: GuardedContextOptions = {},
): Promise<GuardedContext> {
  const stats: GuardedContextStats = {
    requests: 0,
    bytes: 0,
    assetFailures: 0,
    blockedRequests: 0,
  };
  const maxRequests = options.maxRequests ?? SCRAPE_LIMITS.captureMaxRequests;
  const maxBytes = options.maxBytes ?? SCRAPE_LIMITS.captureMaxBytes;
  const blockedTypes = options.blockedResourceTypes ?? DEFAULT_BLOCKED_RESOURCE_TYPES;
  const fetcher = options.fetcher ?? fetchAsset;
  const isBlocked = options.isBlocked ?? isBlockedRequestUrl;

  await context.addInitScript({ content: KEEP_NAMES_HELPER });
  await context.addInitScript(() => {
    const blocked = () => {
      throw new DOMException("Blocked by extraction policy", "SecurityError");
    };
    Object.defineProperty(window, "WebSocket", { value: blocked, configurable: false });
    Object.defineProperty(window, "Worker", { value: blocked, configurable: false });
    Object.defineProperty(window, "SharedWorker", { value: blocked, configurable: false });
  });

  await context.routeWebSocket(/.*/, async (ws: WebSocketRoute) => {
    stats.blockedRequests += 1;
    await ws.close({ code: 1008, reason: "Blocked by extraction policy" }).catch(() => undefined);
  });

  const handler = async (route: Route) => {
    const request = route.request();
    if (options.signal?.aborted) {
      await route.abort("aborted");
      return;
    }
    const url = request.url();
    if (
      !ALLOWED_METHODS.has(request.method()) ||
      !isFetchableScheme(url) ||
      blockedTypes.has(request.resourceType()) ||
      stats.requests >= maxRequests
    ) {
      stats.blockedRequests += 1;
      await route.abort("blockedbyclient");
      return;
    }
    stats.requests += 1;
    if (await isBlocked(url).catch(() => true)) {
      stats.blockedRequests += 1;
      await route.abort("blockedbyclient");
      return;
    }
    try {
      const remaining = maxBytes - stats.bytes;
      if (remaining <= 0) {
        throw new Error("capture byte budget exhausted");
      }
      // Image CDNs negotiate AVIF/WebP from Accept; ask for what the page would.
      const accept = request.resourceType() === "image" ? request.headers().accept : undefined;
      const response = await fetcher(url, 0, {
        ...(options.signal ? { signal: options.signal } : {}),
        ...(accept ? { accept } : {}),
        maxBytes: remaining,
        reserveBytes: (chunk) => stats.bytes + chunk <= maxBytes,
      });
      stats.bytes += response.body.length;
      options.onAsset?.(url, request.resourceType(), response);
      await route.fulfill({
        status: response.status,
        headers: {
          "content-type": response.contentType,
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
        body: response.body,
      });
    } catch {
      stats.assetFailures += 1;
      await route.abort("failed");
    }
  };

  await context.route("**/*", handler);

  return {
    context,
    stats,
    async dispose() {
      let timer: NodeJS.Timeout | undefined;
      const cleanup = (async () => {
        await context.unrouteAll({ behavior: "ignoreErrors" }).catch(() => undefined);
        await context.close().catch(() => undefined);
      })();
      const bound = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, 5_000);
        timer.unref?.();
      });
      try {
        await Promise.race([cleanup, bound]);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
