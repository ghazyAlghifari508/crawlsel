import http from "node:http";
import { afterAll, beforeAll, beforeEach } from "vitest";
import {
  type CrawlExtractionDependencies,
  createCrawlExtractionHandler,
} from "~/features/scrape/services/crawl/handler";
import {
  createHandlerRegistry,
  type ExtractionHandler,
} from "~/features/scrape/services/jobs/handlers";
import { submitScrapeJob } from "~/features/scrape/services/workspace/submit";
import {
  CRAWL_FIXTURE_HOST,
  type CrawlFixtureServer,
  isCrawlFixtureHost,
  startCrawlFixtureServer,
} from "~/features/scrape/tests/crawl-fixture-server";
import { createHtmlWorkerFixture, waitFor } from "~/features/scrape/tests/html-worker-fixture";
import { ExtractionError } from "~/lib/errors";
import type { FetchAssetOptions, FetchedAsset } from "~/lib/fetch-html";
import type { FileSystemArtifactStore } from "~/lib/storage/fs-store";

export {
  CRAWL_DELAY_HOST,
  CRAWL_FIXTURE_HOST,
  CRAWL_FIXTURE_SUBDOMAIN,
  CRAWL_ROBOTS_FAIL_HOST,
} from "~/features/scrape/tests/crawl-fixture-server";

export interface CrawlSettingsInput {
  maxPages?: number;
  maxDepth?: number;
  urlRegex?: string;
  mainContentOnly?: boolean;
  followSubdomains?: boolean;
  includeLinks?: boolean;
  includeImages?: boolean;
}

const fixture = createHtmlWorkerFixture();
const pageRequests: string[] = [];
let fixtureServer: CrawlFixtureServer | null = null;

/** Fixture-only transport mapping public-looking fixture hosts to one local server. */
export async function crawlFixtureFetch(
  rawUrl: string,
  redirects = 0,
  options: FetchAssetOptions = {},
): Promise<FetchedAsset> {
  if (options.allowUrl && !(await options.allowUrl(rawUrl))) {
    throw new ExtractionError("PRIVATE_URL_BLOCKED", "URL is outside the allowed scope.");
  }
  const parsed = new URL(rawUrl);
  if (
    (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
    parsed.username.length > 0 ||
    parsed.password.length > 0 ||
    !isCrawlFixtureHost(parsed.hostname)
  ) {
    throw new ExtractionError("PRIVATE_URL_BLOCKED");
  }
  if (redirects > 3) throw new ExtractionError("WEBSITE_BLOCKED", "Too many redirects.");
  if (options.signal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
  if (parsed.pathname !== "/robots.txt") pageRequests.push(rawUrl);
  if (!fixtureServer) throw new Error("Crawl fixture server is not running.");

  const { promise, resolve, reject } = Promise.withResolvers<FetchedAsset>();
  let settled = false;
  let size = 0;
  const chunks: Buffer[] = [];
  let timer: NodeJS.Timeout | undefined;
  const request = http.get(
    `${fixtureServer.origin}${parsed.pathname}${parsed.search}`,
    { headers: { host: parsed.host, "accept-encoding": "identity" } },
    (response) => {
      const finish = (handler: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        options.signal?.removeEventListener("abort", abort);
        handler();
      };
      const abort = () => {
        request.destroy();
        finish(() => reject(new ExtractionError("JOB_TIMEOUT")));
      };
      response.on("error", (error) => finish(() => reject(error)));
      response.on("data", (chunk: Buffer) => {
        if (settled) return;
        size += chunk.length;
        if (
          (options.reserveBytes && !options.reserveBytes(chunk.length)) ||
          size > (options.maxBytes ?? 15_000_000)
        ) {
          request.destroy();
          finish(() =>
            reject(
              new ExtractionError("NO_ANALYZABLE_CONTENT", "Asset is too large.", {
                failureReason: "asset-too-large",
              }),
            ),
          );
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => {
        const location = response.headers.location;
        if (location && (response.statusCode ?? 0) >= 300 && (response.statusCode ?? 0) < 400) {
          finish(() => {
            crawlFixtureFetch(new URL(location, rawUrl).href, redirects + 1, options).then(
              resolve,
              reject,
            );
          });
          return;
        }
        finish(() =>
          resolve({
            body: Buffer.concat(chunks),
            status: response.statusCode ?? 0,
            contentType: String(response.headers["content-type"] ?? "application/octet-stream"),
            finalUrl: rawUrl,
            ...(response.headers["retry-after"]
              ? { retryAfter: String(response.headers["retry-after"]) }
              : {}),
          }),
        );
      });
      options.signal?.addEventListener("abort", abort, { once: true });
      timer = setTimeout(
        () => {
          request.destroy();
          finish(() => reject(new ExtractionError("FETCH_TIMEOUT")));
        },
        Math.min(options.timeoutMs ?? 25_000, 25_000),
      );
      timer.unref?.();
    },
  );
  request.on("error", (error) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    reject(error);
  });
  request.end();
  return promise;
}

export function createCrawlHandler(overrides: Partial<CrawlExtractionDependencies> = {}) {
  return createCrawlExtractionHandler({
    fetchAsset: crawlFixtureFetch,
    wait: async () => undefined,
    ...overrides,
  });
}

export function crawlBody(path = "/", settings?: CrawlSettingsInput, host = CRAWL_FIXTURE_HOST) {
  return {
    url: `https://${host}${path}`,
    mode: "crawl" as const,
    ...(settings ? { settings } : {}),
  };
}

export const crawlWorkerFixture = {
  connection: fixture.connection,
  owner: fixture.owner,
  store: fixture.store,
  readJob: fixture.readJob,
  waitFor,
  requests: () => [...pageRequests],
  resetRequests: () => {
    pageRequests.length = 0;
  },
  async submit(userId: string, body: unknown, handler = createCrawlHandler()) {
    return submitScrapeJob({
      db: fixture.connection.db,
      registry: createHandlerRegistry({ crawl: handler }),
      userId,
      body,
    });
  },
  async start(handler: ExtractionHandler, store: FileSystemArtifactStore, jobTimeoutMs?: number) {
    return fixture.startLoop({
      handlers: { crawl: handler },
      store,
      acquireBrowser: async () => {
        throw new ExtractionError("CAPTURE_FAILED", "Crawl must not acquire a browser.");
      },
      ...(jobTimeoutMs === undefined ? {} : { jobTimeoutMs }),
    });
  },
};

beforeEach(() => {
  pageRequests.length = 0;
});

beforeAll(async () => {
  fixtureServer = await startCrawlFixtureServer();
});

afterAll(async () => {
  if (fixtureServer) await fixtureServer.close();
});
