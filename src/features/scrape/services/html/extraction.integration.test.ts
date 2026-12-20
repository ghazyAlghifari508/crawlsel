import http from "node:http";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scrapeArtifacts } from "~/db/schema";
import type { ResourceFetcher } from "~/features/scrape/services/capture/guard-context";
import { capturePage } from "~/features/scrape/services/capture/session";
import type { CssFetcher } from "~/features/scrape/services/html/document";
import {
  createHtmlExtractionHandler,
  type HtmlExtractionDependencies,
} from "~/features/scrape/services/html/handler";
import { handlePreviewRequest } from "~/features/scrape/services/html/preview-http";
import { createHandlerRegistry } from "~/features/scrape/services/jobs/handlers";
import { readOwnedArtifact } from "~/features/scrape/services/read/artifact";
import { handleArtifactRequest } from "~/features/scrape/services/read/artifact-http";
import { readScrapeDetail } from "~/features/scrape/services/read/detail";
import { loadScrapeHistoryPage } from "~/features/scrape/services/read/history";
import { deleteScrapeHistoryEntry } from "~/features/scrape/services/read/history-delete";
import { submitScrapeJob } from "~/features/scrape/services/workspace/submit";
import {
  createHtmlWorkerFixture,
  htmlBody,
  waitFor,
} from "~/features/scrape/tests/html-worker-fixture";
import { parseScrapeHistorySearch } from "~/features/scrape/types/history";
import type { FetchAssetOptions, FetchedAsset } from "~/lib/fetch-html";

const FIXTURE_HOST = "fixture.crawlsel.test";
const fixture = createHtmlWorkerFixture();
const { connection } = fixture;
let server: http.Server;
let localOrigin = "";
const requestedFixtureUrls: string[] = [];

function fixtureFetch(url: string, options: FetchAssetOptions = {}): Promise<FetchedAsset> {
  requestedFixtureUrls.push(url);
  const parsed = new URL(url);
  if (parsed.hostname !== FIXTURE_HOST) {
    return Promise.reject(new Error(`Unexpected fixture host: ${parsed.hostname}`));
  }
  return new Promise((resolve, reject) => {
    const request = http.get(
      `${localOrigin}${parsed.pathname}${parsed.search}`,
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
  });
}

const guardFetcher: ResourceFetcher = (url, _redirects, options) =>
  fixtureFetch(url, options ?? {});
const cssFetcher: CssFetcher = (url, options) => fixtureFetch(url, options);

function fixtureDeps(): HtmlExtractionDependencies {
  return {
    capture: (browser, options) =>
      capturePage(browser, {
        ...options,
        guard: {
          fetcher: guardFetcher,
          isBlocked: async (url) => {
            try {
              return new URL(url).hostname !== FIXTURE_HOST;
            } catch {
              return true;
            }
          },
        },
      }),
    fetchCss: cssFetcher,
  };
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const pathname = (req.url ?? "/").split("?")[0];
    if (pathname === "/page") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html>
<html>
<head>
  <title>Crawlsel HTML E2E</title>
  <link rel="stylesheet" href="/theme.css">
  <style>.inline{font-weight:600}</style>
</head>
<body>
  <h1 id="shell">Initial Shell</h1>
  <p>A visible paragraph that satisfies analyzable content checks.</p>
  <iframe id="embed" title="Embedded" src="/frame"></iframe>
  <script>
    setTimeout(() => {
      const main = document.createElement("main");
      main.id = "dynamic";
      main.innerHTML = '<h2 id="rendered-heading">JavaScript Rendered Heading</h2><p>Rendered after the configured wait.</p>';
      document.body.appendChild(main);
    }, 1500);
  </script>
</body>
</html>`);
      return;
    }
    if (pathname === "/frame") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end('<html><body><p id="frame-content">Embedded frame content</p></body></html>');
      return;
    }
    if (pathname === "/theme.css") {
      res.writeHead(200, { "Content-Type": "text/css" });
      res.end(".from-theme{color:#262626}body{background:#ffffff}");
      return;
    }
    if (pathname === "/slow-page") {
      const timer = setTimeout(() => {
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end("<html><body>slow</body></html>");
      }, 5000);
      req.on("close", () => clearTimeout(timer));
      return;
    }
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("missing");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No fixture address");
  localOrigin = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

describe("Scrape HTML end to end with local Chromium", () => {
  it("runs submission, worker capture, artifacts, preview access, history and deletion", async () => {
    const userId = await fixture.owner();
    const fs = await fixture.store();
    const handler = createHtmlExtractionHandler(fixtureDeps());
    const registry = createHandlerRegistry({ html: handler });
    const started = Date.now();
    const submitted = await submitScrapeJob({
      db: connection.db,
      registry,
      userId,
      body: htmlBody(`https://${FIXTURE_HOST}/page`, {
        waitMs: 1800,
        includeIframes: true,
      }),
    });
    expect(submitted).toMatchObject({ mode: "html", status: "queued" });

    const { loop, controller } = await fixture.startLoop({
      handlers: { html: handler },
      store: fs,
    });
    await waitFor(async () => (await fixture.readJob(submitted.id)).status === "completed", {
      timeoutMs: 60_000,
    });
    controller.abort();
    await loop.done;
    const elapsed = Date.now() - started;
    expect(elapsed).toBeGreaterThanOrEqual(1800);
    expect(requestedFixtureUrls.every((url) => new URL(url).hostname === FIXTURE_HOST)).toBe(true);

    const row = await fixture.readJob(submitted.id);
    expect(row).toMatchObject({
      status: "completed",
      title: "Crawlsel HTML E2E",
      jobToken: null,
    });
    const metadata = row.metadata;
    expect(metadata).toMatchObject({
      mode: "html",
      stage: "completed",
      progress: 100,
      finalUrl: `https://${FIXTURE_HOST}/page`,
      httpStatus: 200,
      viewport: { width: 1440, height: 900 },
      iframesInlined: 1,
    });
    expect(metadata.htmlArtifactId).toBeTypeOf("string");
    expect(metadata.previewHtmlArtifactId).toBeTypeOf("string");
    expect(metadata.screenshotArtifactId).toBeTypeOf("string");

    const detail = await readScrapeDetail(connection.db, { scrapeId: submitted.id, userId });
    expect(detail.artifacts.map((artifact) => artifact.kind).sort()).toEqual([
      "html",
      "preview_html",
      "screenshot",
    ]);
    const htmlArtifact = await readOwnedArtifact(connection.db, fs, {
      artifactId: metadata.htmlArtifactId ?? "",
      scrapeId: submitted.id,
      userId,
    });
    const html = new TextDecoder().decode(htmlArtifact.body);
    expect(html).toContain("JavaScript Rendered Heading");
    expect(html).toContain('data-crawlsel-inline="https://fixture.crawlsel.test/theme.css"');
    expect(html).toContain(".from-theme{color:#262626}");
    expect(html).toContain('<base href="https://fixture.crawlsel.test/page">');
    expect(html).toContain('<meta name="viewport" content="width=1440">');
    expect(html).toContain("srcdoc=");
    expect(html).toContain("Embedded frame content");
    expect(html).toContain("setTimeout");
    expect(metadata.htmlBytes).toBe(htmlArtifact.body.byteLength);

    const previewArtifact = await readOwnedArtifact(connection.db, fs, {
      artifactId: metadata.previewHtmlArtifactId ?? "",
      scrapeId: submitted.id,
      userId,
    });
    const preview = new TextDecoder().decode(previewArtifact.body);
    expect(preview).toContain("JavaScript Rendered Heading");
    expect(preview).toContain("Initial Shell");
    expect(preview).not.toContain("<script");
    expect(preview).not.toContain("<iframe");
    expect(preview).not.toContain("setTimeout");
    expect(preview).toContain("default-src 'none'");
    expect(preview).not.toContain('src="https://fixture.crawlsel.test');
    expect(preview).not.toContain('href="https://fixture.crawlsel.test');

    const screenshotArtifact = await readOwnedArtifact(connection.db, fs, {
      artifactId: metadata.screenshotArtifactId ?? "",
      scrapeId: submitted.id,
      userId,
    });
    expect(screenshotArtifact.contentType).toBe("image/jpeg");
    expect(screenshotArtifact.body.byteLength).toBeGreaterThan(1000);
    expect(Array.from(screenshotArtifact.body.slice(0, 3))).toEqual([0xff, 0xd8, 0xff]);

    const ownerDeps = {
      requireUser: async () => ({ id: userId }),
      db: connection.db,
      store: fs,
    };
    const previewResponse = await handlePreviewRequest({ id: submitted.id }, ownerDeps);
    expect(previewResponse.status).toBe(200);
    expect(previewResponse.headers.get("Content-Security-Policy")).toContain("sandbox;");
    const htmlResponse = await handleArtifactRequest(
      { id: submitted.id, artifactId: metadata.htmlArtifactId ?? "" },
      new Request("http://localhost/api/scrape/x/artifact/y"),
      ownerDeps,
    );
    expect(htmlResponse.status).toBe(200);
    expect(htmlResponse.headers.get("Content-Disposition")).toContain("attachment;");

    const strangerId = await fixture.owner();
    const foreign = await handlePreviewRequest(
      { id: submitted.id },
      { ...ownerDeps, requireUser: async () => ({ id: strangerId }) },
    );
    expect(foreign.status).toBe(404);

    const history = await loadScrapeHistoryPage(
      connection.db,
      userId,
      parseScrapeHistorySearch({ pageSize: 10 }),
    );
    expect(history.items.items).toEqual([
      expect.objectContaining({ id: submitted.id, title: "Crawlsel HTML E2E", mode: "html" }),
    ]);
    const artifactRows = await connection.db
      .select()
      .from(scrapeArtifacts)
      .where(eq(scrapeArtifacts.scrapeId, submitted.id));
    expect(await deleteScrapeHistoryEntry(connection.db, fs, userId, submitted.id)).toBe(true);
    await expect(
      readScrapeDetail(connection.db, { scrapeId: submitted.id, userId }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    expect((await handlePreviewRequest({ id: submitted.id }, ownerDeps)).status).toBe(404);
    for (const artifact of artifactRows) {
      expect(await fs.get(artifact.storageKey)).toBeNull();
    }
  }, 120_000);

  it("fails timed-out real captures cleanly with JOB_TIMEOUT and no artifacts", async () => {
    const userId = await fixture.owner();
    const fs = await fixture.store();
    const handler = createHtmlExtractionHandler(fixtureDeps());
    const submitted = await submitScrapeJob({
      db: connection.db,
      registry: createHandlerRegistry({ html: handler }),
      userId,
      body: htmlBody(`https://${FIXTURE_HOST}/slow-page`),
    });
    const started = Date.now();
    const { loop, controller } = await fixture.startLoop({
      handlers: { html: handler },
      store: fs,
      jobTimeoutMs: 600,
    });
    await waitFor(async () => (await fixture.readJob(submitted.id)).status === "failed", {
      timeoutMs: 30_000,
    });
    controller.abort();
    await loop.done;
    const row = await fixture.readJob(submitted.id);
    expect(row.metadata).toMatchObject({
      errorDetail: "JOB_TIMEOUT",
      errorSource: "worker",
      failedAtStage: "capturing",
    });
    expect(Date.now() - started).toBeLessThan(5000);
    const artifacts = await connection.db
      .select()
      .from(scrapeArtifacts)
      .where(eq(scrapeArtifacts.scrapeId, submitted.id));
    expect(artifacts).toHaveLength(0);
    const detail = await readScrapeDetail(connection.db, { scrapeId: submitted.id, userId });
    expect(detail.artifacts).toHaveLength(0);
  }, 60_000);
});
