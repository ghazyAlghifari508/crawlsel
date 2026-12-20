import http from "node:http";
import { afterAll, beforeAll } from "vitest";
import type { ResourceFetcher } from "~/features/scrape/services/capture/guard-context";
import { LocalChromiumProvider } from "~/features/scrape/services/capture/local-provider";
import type { BrowserLease } from "~/features/scrape/services/capture/provider";
import { capturePage } from "~/features/scrape/services/capture/session";
import {
  createImagesExtractionHandler,
  type ImagesExtractionDependencies,
} from "~/features/scrape/services/images/handler";
import { createHandlerRegistry } from "~/features/scrape/services/jobs/handlers";
import { submitScrapeJob } from "~/features/scrape/services/workspace/submit";
import { createHtmlWorkerFixture, waitFor } from "~/features/scrape/tests/html-worker-fixture";
import { SCRAPE_MAX_ASSET_BYTES } from "~/features/scrape/types/limits";
import { ExtractionError } from "~/lib/errors";
import type { FetchAssetOptions, FetchedAsset } from "~/lib/fetch-html";
import type { FileSystemArtifactStore } from "~/lib/storage/fs-store";

const IMAGE_FIXTURE_HOST = "images.fixture.crawlsel.test";
export const IMAGE_PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c636000020000050001a5f645400000000049454e44ae426082",
  "hex",
);
export const IMAGE_SAFE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>';

const fixture = createHtmlWorkerFixture();
const provider = new LocalChromiumProvider();
const assetRequests: string[] = [];
let server: http.Server;
let localOrigin = "";
let releasedLeases = 0;

function page(images: string, title = "Image Worker Fixture"): string {
  return `<!doctype html><html><head><title>${title}</title></head><body>
    <h1>Controlled image worker fixture</h1>
    <p>Enough readable page text for capture assessment.</p>
    ${images}
    <script>const lazy=document.querySelector('[data-src]');if(lazy)lazy.src=lazy.dataset.src;</script>
  </body></html>`;
}

function serverHandler(request: http.IncomingMessage, response: http.ServerResponse): void {
  const pathname = (request.url ?? "/").split("?")[0];
  if (pathname === "/robots.txt") {
    response.writeHead(200, { "Content-Type": "text/plain" });
    response.end("User-agent: *\nAllow: /\n");
    return;
  }
  if (pathname === "/page") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(
      page(`<img src="/valid.png#gallery" alt="Company logo">
        <img srcset="/responsive.png 1x" alt="Responsive">
        <link rel="icon" href="/icon.svg">
        <img data-src="/lazy.png" alt="Lazy">
        <div style="background-image:url('/background.png')"></div>`),
    );
    return;
  }
  if (pathname === "/partial") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(
      page(`<img src="/valid.png" alt="Company logo">
        <img src="/invalid.png" alt="Broken">
        <img src="/mismatch.png" alt="Mismatch">
        <img src="/unsafe.svg" alt="Unsafe">
        <img src="/missing.png" alt="Missing">
        <img src="/oversized.png" alt="Oversized">`),
    );
    return;
  }
  if (pathname === "/security") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(
      page(`<img src="/redirect.png" alt="Redirected">
        <img src="/redirect-private.png" alt="Private redirect">
        <img src="http://127.0.0.1/private.png" alt="Private destination">
        <img src="/unsupported.tiff" alt="Unsupported format">`),
    );
    return;
  }
  if (pathname === "/quota") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(
      page('<img src="/valid.png" alt="Company logo"><img src="/responsive.png" alt="Other">'),
    );
    return;
  }
  if (pathname === "/all-failed") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(
      page('<img src="/invalid.png" alt="Broken"><img src="/invalid-2.png" alt="Broken">'),
    );
    return;
  }
  if (pathname === "/empty" || pathname === "/retry") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(
      page(
        pathname === "/retry" ? '<img src="/valid.png" alt="Company logo">' : "",
        "Image Fixture",
      ),
    );
    return;
  }
  if (pathname === "/slow") {
    const timer = setTimeout(() => {
      response.writeHead(200, { "Content-Type": "text/html" });
      response.end(page("", "Slow Image Fixture"));
    }, 5000);
    request.on("close", () => clearTimeout(timer));
    return;
  }
  if (["/valid.png", "/responsive.png", "/lazy.png", "/background.png"].includes(pathname ?? "")) {
    response.writeHead(200, { "Content-Type": "image/png" });
    response.end(IMAGE_PNG);
    return;
  }
  if (pathname === "/icon.svg") {
    response.writeHead(200, { "Content-Type": "image/svg+xml" });
    response.end(IMAGE_SAFE_SVG);
    return;
  }
  if (pathname === "/invalid.png" || pathname === "/invalid-2.png") {
    response.writeHead(200, { "Content-Type": "image/png" });
    response.end("not a png");
    return;
  }
  if (pathname === "/mismatch.png") {
    response.writeHead(200, { "Content-Type": "image/jpeg" });
    response.end(IMAGE_PNG);
    return;
  }
  if (pathname === "/unsafe.svg") {
    response.writeHead(200, { "Content-Type": "image/svg+xml" });
    response.end('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    return;
  }
  if (pathname === "/oversized.png") {
    response.writeHead(200, { "Content-Type": "image/png" });
    response.end(Buffer.alloc(SCRAPE_MAX_ASSET_BYTES + 1));
    return;
  }
  if (pathname === "/unsupported.tiff") {
    response.writeHead(200, { "Content-Type": "image/tiff" });
    response.end("II*\x00unsupported");
    return;
  }
  if (pathname === "/missing.png") {
    response.writeHead(404, { "Content-Type": "text/plain" });
    response.end("missing");
    return;
  }
  if (pathname === "/redirect.png") {
    response.writeHead(302, { Location: `https://${IMAGE_FIXTURE_HOST}/valid.png` });
    response.end();
    return;
  }
  if (pathname === "/redirect-private.png") {
    response.writeHead(302, { Location: "http://127.0.0.1/valid.png" });
    response.end();
    return;
  }
  response.writeHead(404, { "Content-Type": "text/plain" });
  response.end("missing");
}

/** Fixture-only transport: public-looking fixture URLs map to one local server. */
async function imageFixtureFetch(
  rawUrl: string,
  redirects = 0,
  options: FetchAssetOptions = {},
): Promise<FetchedAsset> {
  const parsed = new URL(rawUrl);
  if (
    (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
    parsed.hostname !== IMAGE_FIXTURE_HOST
  ) {
    throw new ExtractionError("PRIVATE_URL_BLOCKED");
  }
  if (options.allowUrl && !(await options.allowUrl(rawUrl))) {
    throw new ExtractionError("PRIVATE_URL_BLOCKED");
  }
  if (redirects > 3) throw new ExtractionError("WEBSITE_BLOCKED");
  if (options.signal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
  if (parsed.pathname !== "/robots.txt") assetRequests.push(rawUrl);

  return new Promise<FetchedAsset>((resolve, reject) => {
    let settled = false;
    let size = 0;
    const chunks: Buffer[] = [];
    let timer: NodeJS.Timeout | undefined;
    const request = http.get(
      `${localOrigin}${parsed.pathname}${parsed.search}`,
      { headers: { "accept-encoding": "identity" } },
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
            size > (options.maxBytes ?? SCRAPE_MAX_ASSET_BYTES) ||
            (options.reserveBytes && !options.reserveBytes(chunk.length))
          ) {
            request.destroy();
            finish(() =>
              reject(
                new ExtractionError("NO_ANALYZABLE_CONTENT", "Asset is too large.", {
                  failureReason: "asset-too-large",
                }),
              ),
            );
          }
          chunks.push(chunk);
        });
        response.on("end", () => {
          const location = response.headers.location;
          if (location && (response.statusCode ?? 0) >= 300 && (response.statusCode ?? 0) < 400) {
            response.resume();
            finish(() =>
              resolve(imageFixtureFetch(new URL(location, rawUrl).href, redirects + 1, options)),
            );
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
  });
}

const guardFetcher: ResourceFetcher = (url, redirects, options) =>
  imageFixtureFetch(url, redirects, options);

export function captureWithImageFixture(
  browser: Parameters<typeof capturePage>[0],
  options: Parameters<typeof capturePage>[1],
) {
  return capturePage(browser, {
    ...options,
    guard: {
      fetcher: guardFetcher,
      isBlocked: async (url) => {
        try {
          return new URL(url).hostname !== IMAGE_FIXTURE_HOST;
        } catch {
          return true;
        }
      },
    },
  });
}

export function createImageHandler(overrides: Partial<ImagesExtractionDependencies> = {}) {
  return createImagesExtractionHandler({
    capture: captureWithImageFixture,
    fetchAsset: imageFixtureFetch,
    ...overrides,
  });
}

export function imageBody(
  path: string,
  settings?: { waitMs?: number; measureResolution?: boolean; classifyType?: boolean },
) {
  return {
    url: `https://${IMAGE_FIXTURE_HOST}${path}`,
    mode: "images" as const,
    ...(settings ? { settings } : {}),
  };
}

export function imageHttpDeps(userId: string, store: FileSystemArtifactStore) {
  return { requireUser: async () => ({ id: userId }), db: fixture.connection.db, store };
}

export const imageWorkerFixture = {
  connection: fixture.connection,
  owner: fixture.owner,
  store: fixture.store,
  readJob: fixture.readJob,
  waitFor,
  async submit(userId: string, body: unknown, handler = createImageHandler()) {
    return submitScrapeJob({
      db: fixture.connection.db,
      registry: createHandlerRegistry({ images: handler }),
      userId,
      body,
    });
  },
  async start(
    handler: ReturnType<typeof createImageHandler>,
    store: FileSystemArtifactStore,
    jobTimeoutMs?: number,
  ) {
    return fixture.startLoop({
      handlers: { images: handler },
      store,
      acquireBrowser: async (): Promise<BrowserLease> => {
        const lease = await provider.acquire();
        return {
          ...lease,
          release: async () => {
            releasedLeases += 1;
            await lease.release();
          },
        };
      },
      ...(jobTimeoutMs === undefined ? {} : { jobTimeoutMs }),
    });
  },
  releasedLeases: () => releasedLeases,
  assetRequests: () => [...assetRequests],
};

beforeAll(async () => {
  server = http.createServer(serverHandler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No fixture address");
  localOrigin = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await provider.close();
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});
