import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ResourceFetcher } from "~/features/scrape/services/capture/guard-context";
import { LocalChromiumProvider } from "~/features/scrape/services/capture/local-provider";
import { capturePage } from "~/features/scrape/services/capture/session";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";

let server: http.Server;
let origin = "";

function fixtureFetcher(): ResourceFetcher {
  return async (url, _redirects, options) => {
    const response = await fetch(url, {
      headers: { "accept-encoding": "identity" },
      signal: options?.signal,
    });
    const body = Buffer.from(await response.arrayBuffer());
    if (body.byteLength > (options?.maxBytes ?? 15_000_000)) {
      throw new Error("Asset exceeds fixture byte budget");
    }
    return {
      body,
      status: response.status,
      contentType: response.headers.get("content-type") ?? "application/octet-stream",
      finalUrl: response.url || url,
      ...(response.headers.get("retry-after")
        ? { retryAfter: response.headers.get("retry-after") ?? undefined }
        : {}),
    };
  };
}

beforeAll(async () => {
  server = http.createServer((request, response) => {
    if (request.url === "/") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(`<!doctype html><html><head><title>Image Fixture</title></head><body>
        <h1>Controlled rendered image fixture</h1>
        <p>Enough readable page text for the guarded capture assessment.</p>
        <img id="rendered" src="/pixel.png#fragment" alt="Company logo">
        <img id="responsive" srcset="/pixel.png 1x, /pixel-2.png 2x" alt="Responsive">
        <img id="lazy" data-src="/lazy.png" alt="Lazy loaded">
        <div id="background" style="background-image:url('/background.png')"></div>
        <div id="dynamic-background"></div>
        <link rel="icon" href="/icon.svg">
        <script>
          const lazy = document.querySelector('#lazy');
          lazy.src = lazy.dataset.src;
          const background = document.querySelector('#dynamic-background');
          background.style.backgroundImage = "url('/background-2.png')";
        </script>
      </body></html>`);
      return;
    }
    if (request.url === "/extended") {
      const tinyPng =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(`<!doctype html><html><head><title>Extended</title></head><body>
        <h1>Extended image discovery fixture</h1>
        <p>Enough readable text for the guarded capture assessment.</p>
        <picture>
          <source media="(min-width: 100px)" srcset="/picture.png 1x, /picture-unused.png 2x">
          <img alt="Picture">
        </picture>
        <img data-srcset="/lazy-small.png 320w, /lazy-large.png 1200w" alt="Lazy srcset">
        <div id="shadow-host"></div>
        <div style="background-image: linear-gradient(red, blue), image-set(url('/image-set.png') 1x, url('/image-set-2x.png') 2x)"></div>
        <svg width="10" height="10"><image href="/svg-child.png" width="10" height="10"/></svg>
        <video poster="/poster.png"></video>
        <input type="image" src="/input-btn.png" alt="Go">
        <img src="${tinyPng}" alt="Data PNG">
        <img src="/pixel-counter.png?event=page_view" width="1" height="1" alt="">
        <img src="blob:https://example.com/1234" alt="Blob">
        <img src="javascript:alert(1)" alt="JS">
        <img src="data:text/html,<script>1</script>" alt="Bad data">
        <script>
          const root = document.querySelector('#shadow-host').attachShadow({ mode: 'open' });
          root.innerHTML = '<img src="/shadow.png" alt="Shadow">';
        </script>
      </body></html>`);
      return;
    }
    if (request.url === "/cap") {
      const images = Array.from(
        { length: SCRAPE_LIMITS.imageCandidates + 2 },
        (_, index) => `<img src="/pixel-${index}.png" alt="Cap ${index}">`,
      ).join("");
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(`<!doctype html><html><head><title>Candidate Cap</title></head><body>
        <h1>Candidate cap fixture</h1><p>Enough readable text for capture assessment.</p>
        ${images}
      </body></html>`);
      return;
    }
    if (request.url === "/duplicates") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(`<!doctype html><html><head><title>Duplicate Sources</title></head><body>
        <h1>Duplicate source fixture</h1><p>Enough readable text for capture assessment.</p>
        <img src="/same.png" alt="Same image">
        <img srcset="/same.png 1x" alt="Same image">
        <link rel="icon" href="/same.png">
      </body></html>`);
      return;
    }
    if (
      request.url?.startsWith("/pixel") ||
      [
        "/lazy.png",
        "/lazy-small.png",
        "/lazy-large.png",
        "/background.png",
        "/background-2.png",
        "/picture.png",
        "/picture-unused.png",
        "/shadow.png",
        "/image-set.png",
        "/image-set-2x.png",
        "/svg-child.png",
        "/poster.png",
        "/input-btn.png",
      ].includes(request.url ?? "")
    ) {
      response.writeHead(200, { "Content-Type": "image/png" });
      response.end(
        Buffer.from(
          "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c636000020000050001a5f645400000000049454e44ae426082",
          "hex",
        ),
      );
      return;
    }
    if (request.url === "/icon.svg") {
      response.writeHead(200, { "Content-Type": "image/svg+xml" });
      response.end('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>');
      return;
    }
    response.writeHead(404, { "Content-Type": "text/plain" });
    response.end("missing");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No fixture address");
  origin = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

describe("rendered image discovery", () => {
  it("discovers rendered, responsive, lazy, CSS and icon sources without resolution probes when disabled", async () => {
    const provider = new LocalChromiumProvider();
    try {
      const lease = await provider.acquire();
      const result = await capturePage(lease.browser, {
        url: `${origin}/`,
        collectImages: { measureResolution: false },
        guard: {
          fetcher: fixtureFetcher(),
          isBlocked: async (url) => !url.startsWith(origin),
        },
      });
      expect(new Set(result.images?.map((image) => image.url))).toEqual(
        new Set(
          ["/background-2.png", "/background.png", "/icon.svg", "/lazy.png", "/pixel.png"].map(
            (path) => `${origin}${path}`,
          ),
        ),
      );
      expect(result.images?.filter((image) => image.url.endsWith("/pixel.png"))).toHaveLength(2);
      expect(result.images?.filter((image) => image.url.endsWith("/lazy.png"))).toHaveLength(2);
      expect(result.images?.find((image) => image.url.endsWith("/pixel.png"))).toMatchObject({
        source: "img",
        alt: "Company logo",
        width: null,
        height: null,
      });
      expect(result.images?.some((image) => image.source === "srcset")).toBe(true);
      expect(result.images?.some((image) => image.source === "data-src")).toBe(true);
      expect(result.images?.some((image) => image.source === "background")).toBe(true);
      expect(result.images?.some((image) => image.source === "icon")).toBe(true);
      await lease.release();
    } finally {
      await provider.close();
    }
  }, 90_000);

  it("discovers picture, data-srcset best candidate, shadow DOM, CSS image-set, SVG image, poster, data URLs and records skipped schemes", async () => {
    const provider = new LocalChromiumProvider();
    try {
      const lease = await provider.acquire();
      const result = await capturePage(lease.browser, {
        url: `${origin}/extended`,
        collectImages: { measureResolution: false },
        guard: {
          fetcher: fixtureFetcher(),
          isBlocked: async (url) => !url.startsWith(origin),
        },
      });
      const urls = new Set(result.images?.map((image) => image.url));
      expect(urls.has(`${origin}/picture.png`)).toBe(true);
      expect(urls.has(`${origin}/lazy-large.png`)).toBe(true);
      expect(urls.has(`${origin}/lazy-small.png`)).toBe(false);
      expect(urls.has(`${origin}/shadow.png`)).toBe(true);
      expect(urls.has(`${origin}/image-set.png`)).toBe(true);
      expect(urls.has(`${origin}/svg-child.png`)).toBe(true);
      expect(urls.has(`${origin}/poster.png`)).toBe(true);
      expect(urls.has(`${origin}/input-btn.png`)).toBe(true);
      expect(result.images?.some((image) => image.url.startsWith("data:image/png;base64,"))).toBe(
        true,
      );
      expect(
        result.images?.filter((image) => image.declaredPixel).map((image) => image.url),
      ).toEqual([`${origin}/pixel-counter.png?event=page_view`]);
      expect(result.imageDiscoverySkipped).toMatchObject({
        "blob-url": 1,
        "unsupported-scheme": 2,
      });
      await lease.release();
    } finally {
      await provider.close();
    }
  }, 90_000);

  it("enforces the unique candidate cap and deduplicates source variants by URL", async () => {
    const provider = new LocalChromiumProvider();
    try {
      const lease = await provider.acquire();
      const guard = {
        fetcher: fixtureFetcher(),
        isBlocked: async (url: string) => !url.startsWith(origin),
      };
      const capped = await capturePage(lease.browser, {
        url: `${origin}/cap`,
        collectImages: { measureResolution: false },
        guard,
      });
      expect(capped.images).toHaveLength(SCRAPE_LIMITS.imageCandidates);
      expect(capped.imageDiscoverySkipped).toMatchObject({ "candidate-limit": 2 });

      const duplicates = await capturePage(lease.browser, {
        url: `${origin}/duplicates`,
        collectImages: { measureResolution: false },
        guard,
      });
      expect(
        duplicates.images
          ?.filter((image) => image.url.endsWith("/same.png"))
          .map((image) => image.source)
          .sort(),
      ).toEqual(["icon", "img", "srcset"]);
      expect(new Set(capped.images?.map((image) => image.url)).size).toBe(
        SCRAPE_LIMITS.imageCandidates,
      );
      await lease.release();
    } finally {
      await provider.close();
    }
  }, 90_000);
});
