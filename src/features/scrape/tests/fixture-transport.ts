import http from "node:http";
import type { CaptureSessionOptions } from "~/features/scrape/services/capture/session";
import type { FetchAssetOptions, FetchedAsset } from "~/lib/fetch-html";

/** Hostname that only resolves through the test-only transport below. */
export const FIXTURE_HOST = "fixture.crawlsel.test";

export interface FixtureRoute {
  contentType: string;
  body: string | Buffer;
  status?: number;
  /** Holds the response back, to exercise timeouts and cancellation. */
  delayMs?: number;
}

export interface FixtureSite {
  /** Loads `https://fixture.crawlsel.test/<path>` from the local server. */
  fetch: (url: string, options?: FetchAssetOptions) => Promise<FetchedAsset>;
  /** Capture guard that permits the fixture host and nothing else. */
  guard: NonNullable<CaptureSessionOptions["guard"]>;
  requested: string[];
  close: () => Promise<void>;
}

/**
 * Serves deterministic pages to the real guarded capture session. Production
 * URL validation stays untouched; only the fixture transport reaches loopback.
 */
export async function startFixtureSite(
  routes: (path: string) => FixtureRoute | undefined,
): Promise<FixtureSite> {
  const server = http.createServer((req, res) => {
    const route = routes((req.url ?? "/").split("?")[0] ?? "/");
    if (!route) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("missing");
      return;
    }
    const respond = () => {
      res.writeHead(route.status ?? 200, { "Content-Type": route.contentType });
      res.end(route.body);
    };
    if (!route.delayMs) return respond();
    const timer = setTimeout(respond, route.delayMs);
    req.on("close", () => clearTimeout(timer));
  });
  const listening = Promise.withResolvers<void>();
  server.listen(0, "127.0.0.1", listening.resolve);
  await listening.promise;
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No fixture address");
  const origin = `http://127.0.0.1:${address.port}`;
  const requested: string[] = [];

  const fetch = (url: string, options: FetchAssetOptions = {}): Promise<FetchedAsset> => {
    requested.push(url);
    const parsed = new URL(url);
    if (parsed.hostname !== FIXTURE_HOST) {
      return Promise.reject(new Error(`Unexpected fixture host: ${parsed.hostname}`));
    }
    const { promise, resolve, reject } = Promise.withResolvers<FetchedAsset>();
    const request = http.get(
      `${origin}${parsed.pathname}${parsed.search}`,
      { headers: { "accept-encoding": "identity" } },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () =>
          resolve({
            status: response.statusCode ?? 0,
            contentType: String(response.headers["content-type"] ?? "application/octet-stream"),
            body: Buffer.concat(chunks),
            finalUrl: url,
          }),
        );
        response.on("error", reject);
      },
    );
    request.on("error", reject);
    options.signal?.addEventListener(
      "abort",
      () => {
        request.destroy();
        reject(new Error("aborted"));
      },
      { once: true },
    );
    return promise;
  };

  return {
    fetch,
    guard: {
      fetcher: (url, _redirects, options) => fetch(url, options ?? {}),
      isBlocked: async (url) => {
        try {
          return new URL(url).hostname !== FIXTURE_HOST;
        } catch {
          return true;
        }
      },
    },
    requested,
    close: () => {
      const closed = Promise.withResolvers<void>();
      server.close((error) => (error ? closed.reject(error) : closed.resolve()));
      return closed.promise;
    },
  };
}
