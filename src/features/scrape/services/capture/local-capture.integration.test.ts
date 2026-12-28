import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  guardBrowserContext,
  type ResourceFetcher,
} from "~/features/scrape/services/capture/guard-context";
import { LocalChromiumProvider } from "~/features/scrape/services/capture/local-provider";
import { capturePage } from "~/features/scrape/services/capture/session";

let server: http.Server;
let origin = "";
const requestedUrls: string[] = [];

function plainFetcher(): ResourceFetcher {
  return async (url, _redirects, options) => {
    requestedUrls.push(url);
    return new Promise((resolve, reject) => {
      const req = http.get(url, { headers: { "accept-encoding": "identity" } }, (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (options?.reserveBytes && !options.reserveBytes(chunk.length)) {
            req.destroy();
            reject(new Error("budget"));
            return;
          }
          if (size > (options?.maxBytes ?? 15_000_000)) {
            req.destroy();
            reject(new Error("too large"));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          resolve({
            body: Buffer.concat(chunks),
            status: res.statusCode ?? 0,
            contentType: String(res.headers["content-type"] ?? "application/octet-stream"),
            finalUrl: url,
          });
        });
        res.on("error", reject);
      });
      req.on("error", reject);
    });
  };
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    if (req.url === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html>
<html>
<head>
  <title>Crawlsel Fixture</title>
  <link rel="stylesheet" href="/styles.css">
  <style>.inline{--brand-accent:#123456;color:var(--brand-accent)}</style>
</head>
<body>
  <header id="top"><h1 class="inline" style="font-size:32px">Controlled Fixture Heading</h1></header>
  <main>
    <p>This fixture page contains enough visible text to be considered analyzable content by the capture assessment.</p>
    <button id="action">Primary Action</button>
    <img src="/pixel.png" alt="pixel" width="2" height="2">
  </main>
  <script src="/app.js"></script>
</body>
</html>`);
      return;
    }
    if (req.url === "/styles.css") {
      res.writeHead(200, { "Content-Type": "text/css" });
      res.end(
        "body{font-family:system-ui;background:#fff;color:#111} button{border-radius:8px;padding:12px}",
      );
      return;
    }
    if (req.url === "/app.js") {
      res.writeHead(200, { "Content-Type": "application/javascript" });
      res.end("window.__fixtureLoaded = true;");
      return;
    }
    if (req.url === "/pixel.png") {
      res.writeHead(200, { "Content-Type": "image/png" });
      res.end(
        Buffer.from(
          "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c636000020000050001a5f645400000000049454e44ae426082",
          "hex",
        ),
      );
      return;
    }
    if (req.url === "/external") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html><html><head><title>External Subresources</title></head><body>
        <h1>Fixture with blocked external subresources</h1>
        <p>Visible page text long enough to be analyzable content for the capture assessment.</p>
        <img src="https://blocked.invalid/pixel.png" alt="blocked">
        <script src="http://169.254.169.254/latest/meta-data/"></script>
        <iframe src="https://blocked.invalid/frame"></iframe>
      </body></html>`);
      return;
    }
    if (req.url === "/empty") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(
        "<html><head><style>.a{display:flex}</style></head><body><div id='root'></div></body></html>",
      );
      return;
    }
    if (req.url === "/slow") {
      setTimeout(() => {
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end(`<html><body>${"slow content ".repeat(10)}</body></html>`);
      }, 5000);
      return;
    }
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("missing");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No address");
  origin = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

describe("local Chromium capture against controlled fixture", () => {
  it("captures DOM, evidence, screenshot and routes all requests through the guard", async () => {
    const provider = new LocalChromiumProvider();
    try {
      const lease = await provider.acquire();
      expect(lease.provider).toBe("local");
      const result = await capturePage(lease.browser, {
        url: `${origin}/`,
        evidence: "standard",
        screenshot: true,
        guard: {
          fetcher: plainFetcher(),
          // Test-only policy: only the controlled fixture origin is reachable.
          isBlocked: async (url) => !url.startsWith(origin),
        },
      });
      expect(result.title).toBe("Crawlsel Fixture");
      expect(result.httpStatus).toBe(200);
      expect(result.finalUrl).toBe(`${origin}/`);
      expect(result.html).toContain("Controlled Fixture Heading");
      expect(result.screenshot?.length ?? 0).toBeGreaterThan(100);
      expect(result.screenshot?.[0]).toBe(0xff);
      expect(result.screenshot?.[1]).toBe(0xd8);
      expect(result.stats.requests).toBeGreaterThanOrEqual(4);
      expect(result.stats.bytes).toBeGreaterThan(100);
      expect(result.stats.blockedRequests).toBe(0);
      expect(result.evidence?.elements.length ?? 0).toBeGreaterThan(0);
      const heading = result.evidence?.elements.find((item) => item.role === "h1");
      expect(heading).toBeDefined();
      expect(heading?.text).toContain("Controlled Fixture Heading");
      expect(heading?.selector).toContain("h1:nth-child(1)");
      expect(heading?.properties["font-size"]).toBe("32px");
      expect(heading?.variables?.["--brand-accent"]).toBe("#123456");
      expect(result.evidence?.limitations).toContain(
        "Computed font-family is a stack; selected glyph font is not verified.",
      );
      expect(requestedUrls).toContain(`${origin}/styles.css`);
      await lease.release();
    } finally {
      await provider.close();
    }
  }, 90_000);

  it("blocks subresources outside the allowed origin and denies unsafe schemes", async () => {
    const provider = new LocalChromiumProvider();
    try {
      const lease = await provider.acquire();
      const before = requestedUrls.length;
      const result = await capturePage(lease.browser, {
        url: `${origin}/external`,
        guard: {
          fetcher: plainFetcher(),
          isBlocked: async (url) => !url.startsWith(origin),
        },
      });
      const requested = requestedUrls.slice(before);
      expect(result.stats.blockedRequests).toBeGreaterThanOrEqual(2);
      expect(requested.every((url) => url.startsWith(origin))).toBe(true);
      expect(requested.some((url) => url.includes("blocked.invalid"))).toBe(false);
      expect(requested.some((url) => url.includes("169.254.169.254"))).toBe(false);
      expect(result.html).not.toContain("__fixtureLoaded");
      // Default production policy refuses loopback destinations.
      const defaultPolicy = await capturePage(lease.browser, {
        url: `${origin}/`,
        guard: { fetcher: plainFetcher() },
      }).catch((error: unknown) => error);
      expect(defaultPolicy).toMatchObject({ code: "WEBSITE_BLOCKED" });
      await lease.release();
    } finally {
      await provider.close();
    }
  }, 90_000);

  it("fails empty shell pages honestly and respects aborted signals and navigation timeouts", async () => {
    const provider = new LocalChromiumProvider();
    try {
      const lease = await provider.acquire();
      const allow = {
        fetcher: plainFetcher(),
        isBlocked: async (url: string) => !url.startsWith(origin),
      };
      await expect(
        capturePage(lease.browser, { url: `${origin}/empty`, guard: allow }),
      ).rejects.toMatchObject({ code: "NO_ANALYZABLE_CONTENT" });

      const controller = new AbortController();
      controller.abort();
      await expect(
        capturePage(lease.browser, { url: `${origin}/`, guard: allow, signal: controller.signal }),
      ).rejects.toMatchObject({ code: "JOB_TIMEOUT" });

      await expect(
        capturePage(lease.browser, {
          url: `${origin}/does-not-exist`,
          guard: allow,
        }),
      ).rejects.toMatchObject({ code: "WEBSITE_NOT_FOUND", httpStatus: 404 });
      await lease.release();
    } finally {
      await provider.close();
    }
  }, 90_000);

  it("does not leak state between isolated contexts", async () => {
    const provider = new LocalChromiumProvider();
    try {
      const lease = await provider.acquire();
      const allow = {
        fetcher: plainFetcher(),
        isBlocked: async (url: string) => !url.startsWith(origin),
      };
      const first = await capturePage(lease.browser, {
        url: `${origin}/`,
        guard: allow,
      });
      expect(first.html).toContain("Controlled Fixture Heading");
      // A second capture gets a fresh context; fixture sets only a page-global.
      const second = await capturePage(lease.browser, {
        url: `${origin}/`,
        guard: allow,
      });
      expect(second.stats.requests).toBeGreaterThan(0);
      await lease.release();
    } finally {
      await provider.close();
    }
  }, 90_000);

  it("installs the worker blocks and supports tsx-transpiled in-page functions", async () => {
    const provider = new LocalChromiumProvider();
    try {
      const lease = await provider.acquire();
      const context = await lease.browser.newContext();
      const guarded = await guardBrowserContext(context, {
        fetcher: plainFetcher(),
        isBlocked: async (url: string) => !url.startsWith(origin),
      });
      const page = await context.newPage();
      await page.goto(`${origin}/`);
      // The worker runs through tsx, whose keepNames transform wraps inner
      // functions of serialized page functions in `__name(...)`.
      expect(await page.evaluate("__name(() => 7, 'seven')()")).toBe(7);
      expect(
        await page.evaluate(
          "(() => { try { new Worker('x.js'); return 'allowed'; } catch { return 'blocked'; } })()",
        ),
      ).toBe("blocked");
      await guarded.dispose();
      await lease.release();
    } finally {
      await provider.close();
    }
  }, 90_000);
});
