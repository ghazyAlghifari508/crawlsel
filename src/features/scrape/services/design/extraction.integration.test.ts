import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ResourceFetcher } from "~/features/scrape/services/capture/guard-context";
import { capturePage } from "~/features/scrape/services/capture/session";
import { createDesignExtractionHandler } from "~/features/scrape/services/design/handler";
import { buildDesignModel } from "~/features/scrape/services/design/model";
import { createHandlerRegistry } from "~/features/scrape/services/jobs/handlers";
import { readScrapeDetail } from "~/features/scrape/services/read/detail";
import { loadScrapeHistoryPage } from "~/features/scrape/services/read/history";
import { deleteScrapeHistoryEntry } from "~/features/scrape/services/read/history-delete";
import { submitScrapeJob } from "~/features/scrape/services/workspace/submit";
import { createHtmlWorkerFixture, waitFor } from "~/features/scrape/tests/html-worker-fixture";
import { parseVisualEvidence } from "~/features/scrape/types/design-evidence";
import { parseScrapeHistorySearch } from "~/features/scrape/types/history";
import { projectDesignLanguage } from "~/features/scrape/utils/design/language-tokens";
import { inspectorFromModel } from "~/features/scrape/utils/design/md-inspector";
import { validatePublicDesignMd as validateDesignMd } from "~/features/scrape/utils/design/public-document";
import {
  designThemeOptions,
  designViewportOptions,
} from "~/features/scrape/utils/design/view-contexts";
import type { FetchAssetOptions, FetchedAsset } from "~/lib/fetch-html";

const FIXTURE_HOST = "fixture.crawlsel.test";
const fixture = createHtmlWorkerFixture();
const { connection } = fixture;
let server: http.Server;
let localOrigin = "";

function fixtureFetch(url: string, options: FetchAssetOptions = {}): Promise<FetchedAsset> {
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

const DESIGN_PAGE = `<!doctype html>
<html>
<head>
  <title>Crawlsel Design E2E</title>
  <style>
    :root { --brand-accent: #123456; }
    body { margin: 0; background: #ffffff; color: #111111; font-family: Inter, sans-serif; }
    h1 { font-size: 48px; line-height: 1.1; color: #155eef; }
    p { font-size: 16px; line-height: 1.5; color: #333333; }
    .card { background: #f8fafc; border: 1px solid #e5e5e5; border-radius: 24px; padding: 24px; }
    button.cta { background: #155eef; color: #ffffff; border: 0; border-radius: 8px; padding: 12px 16px; box-shadow: 0 1px 3px rgba(0,0,0,0.2); }
    @media (max-width: 600px) { button.cta { border-radius: 16px; } h1 { font-size: 32px; } }
    @media (prefers-color-scheme: dark) {
      body { background: #000000; color: #ffffff; }
      .card { background: #111111; }
    }
  </style>
</head>
<body>
  <header><nav>Fixture navigation</nav></header>
  <main>
    <h1>Measured Design Heading</h1>
    <p>This fixture page contains enough visible text to be considered analyzable content by capture assessment.</p>
    <section class="card"><p>Card surface copy for measured spacing and radii.</p></section>
    <button class="cta">Primary Action</button>
    <div style="display:none">Hidden-Display</div>
    <div hidden>Hidden-Attribute</div>
  </main>
</body>
</html>`;

beforeAll(async () => {
  server = http.createServer((request, response) => {
    if (request.url === "/page") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(DESIGN_PAGE);
      return;
    }
    response.writeHead(404, { "Content-Type": "text/plain" });
    response.end("missing");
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

describe("Generate DESIGN.md end to end with local Chromium", () => {
  it("runs submission, multi-context capture, model, document persistence, ownership and deletion", async () => {
    const userId = await fixture.owner();
    const stranger = await fixture.owner();
    const fs = await fixture.store();
    const handler = createDesignExtractionHandler({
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
      generate: {
        aiConfig: {
          configured: false,
          reason: "missing-model",
          baseUrl: "http://localhost:20128/v1",
          model: "",
        },
      },
    });
    const submitted = await submitScrapeJob({
      db: connection.db,
      registry: createHandlerRegistry({ design: handler }),
      userId,
      body: {
        url: `https://${FIXTURE_HOST}/page`,
        mode: "design",
        settings: {
          viewport: "both",
          theme: "both",
          depth: "standard",
          focus: "complete",
          codeReference: "both",
        },
      },
    });
    const { loop, controller } = await fixture.startLoop({
      handlers: { design: handler },
      store: fs,
    });
    await waitFor(async () => (await fixture.readJob(submitted.id)).status === "completed", {
      timeoutMs: 90_000,
    });
    controller.abort();
    await loop.done;

    const row = await fixture.readJob(submitted.id);
    expect(row).toMatchObject({
      status: "completed",
      title: "Crawlsel Design E2E",
      mode: "design",
      jobToken: null,
    });
    const storedEvidence = parseVisualEvidence(row.metadata.visualEvidence);
    expect(storedEvidence).not.toBeNull();
    if (!storedEvidence) throw new Error("Expected stored evidence");
    expect(storedEvidence.sourceUrl).toBe(`https://${FIXTURE_HOST}/page`);
    expect(storedEvidence.viewport).toEqual({ width: 1440, height: 900 });
    expect(storedEvidence.colorScheme).toBe("light");
    expect(storedEvidence.additionalViews).toHaveLength(3);
    expect(
      storedEvidence.additionalViews?.map((view) => [view.viewport.width, view.colorScheme]),
    ).toEqual([
      [1440, "dark"],
      [390, "light"],
      [390, "dark"],
    ]);
    expect(storedEvidence.elements.every((element) => !element.text.includes("Hidden-"))).toBe(
      true,
    );
    expect(row.metadata).toMatchObject({
      designModelVersion: 3,
      designDocumentVersion: 1,
      aiEnrichment: "unavailable",
      aiEnrichmentCause: "unconfigured",
      finalUrl: `https://${FIXTURE_HOST}/page`,
      httpStatus: 200,
    });

    const detail = await readScrapeDetail(connection.db, {
      scrapeId: submitted.id,
      userId,
    });
    expect(detail.document?.designLanguage?.views).toHaveLength(4);
    expect(detail.metadata.visualEvidence).toBeUndefined();
    expect(detail.metadata.hasDesignEvidence).toBe(true);
    expect(
      detail.document?.designLanguage?.views[0]?.components.some((family) => family.role === "cta"),
    ).toBe(true);
    const document = detail.document?.designMd ?? "";
    expect(document).toContain("# Crawlsel Design E2E - Style Reference");
    expect(validateDesignMd(document)).toEqual([]);
    expect(document).toContain("Responsive Design");
    expect(document).toMatch(/light|dark/i);
    expect(document).toContain("#155eef");
    expect(document).toContain("8px");
    expect(document).toContain("16px");
    expect(document).not.toMatch(/nth-child\(/);

    const model = buildDesignModel(storedEvidence);
    expect(designViewportOptions(model).map((option) => option.label)).toEqual([
      "Desktop",
      "Mobile",
    ]);
    expect(designThemeOptions(model, "desktop")).toEqual(["light", "dark"]);
    expect(designThemeOptions(model, "mobile")).toEqual(["light", "dark"]);
    expect(model.comparisons?.some((entry) => entry.kind === "responsive")).toBe(true);
    expect(model.comparisons?.some((entry) => entry.kind === "theme")).toBe(true);
    const language = detail.document?.designLanguage;
    if (!language) throw new Error("Expected persisted canonical design language");
    const projected = projectDesignLanguage(language, detail.title ?? "Fixture");
    if (!projected) throw new Error("Expected token projection");
    const inspector = inspectorFromModel(projected, "observed");
    expect(inspector?.verification).toBe("observed");
    expect(inspector?.colors.length).toBeGreaterThan(0);
    expect(inspector?.radii.some((token) => token.value === "8px")).toBe(true);
    expect(inspector?.radii.some((token) => token.value === "16px")).toBe(true);

    await expect(
      readScrapeDetail(connection.db, { scrapeId: submitted.id, userId: stranger }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });

    const history = await loadScrapeHistoryPage(
      connection.db,
      userId,
      parseScrapeHistorySearch({ mode: "design", status: "completed" }),
    );
    expect(history.items.items.map((item) => item.id)).toContain(submitted.id);
    expect(await deleteScrapeHistoryEntry(connection.db, fs, userId, submitted.id)).toBe(true);
    await expect(
      readScrapeDetail(connection.db, { scrapeId: submitted.id, userId }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    expect(
      (
        await loadScrapeHistoryPage(
          connection.db,
          userId,
          parseScrapeHistorySearch({ pageSize: 10 }),
        )
      ).items.items,
    ).toEqual([]);
  }, 120_000);
});
