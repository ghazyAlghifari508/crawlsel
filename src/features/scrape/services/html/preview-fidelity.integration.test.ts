import { type Browser, chromium, type Frame } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ScrapeMetadata } from "~/db/schema";
import { capturePage } from "~/features/scrape/services/capture/session";
import { createHtmlExtractionHandler } from "~/features/scrape/services/html/handler";
import { createHandlerRegistry } from "~/features/scrape/services/jobs/handlers";
import { readOwnedArtifact } from "~/features/scrape/services/read/artifact";
import { submitScrapeJob } from "~/features/scrape/services/workspace/submit";
import { fidelityRoutes } from "~/features/scrape/tests/fidelity-fixture";
import {
  FIXTURE_HOST,
  type FixtureSite,
  startFixtureSite,
} from "~/features/scrape/tests/fixture-transport";
import {
  createHtmlWorkerFixture,
  htmlBody,
  waitFor,
} from "~/features/scrape/tests/html-worker-fixture";

const fixture = createHtmlWorkerFixture();
const { connection } = fixture;

let site: FixtureSite;
let browser: Browser;
let previewHtml = "";
let exportHtml = "";
let metadata: ScrapeMetadata;
let frame: Frame;
const previewRequests: string[] = [];

/** Renders the stored preview exactly like the result view does. */
async function renderPreview(html: string): Promise<Frame> {
  const context = await browser.newContext({
    viewport: { width: 1600, height: 1000 },
    colorScheme: "dark",
  });
  const page = await context.newPage();
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (url === "http://app.test/") {
      return route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" });
    }
    previewRequests.push(url);
    return route.abort();
  });
  await page.goto("http://app.test/");
  await page.evaluate((source) => {
    const element = document.createElement("iframe");
    element.setAttribute("sandbox", "");
    element.style.width = "1440px";
    element.style.height = "900px";
    element.srcdoc = source;
    document.body.appendChild(element);
  }, html);
  await page.waitForLoadState("networkidle");
  const child = page.frames()[1];
  if (!child) throw new Error("Preview frame did not load");
  await child.evaluate(() => document.fonts.ready);
  return child;
}

beforeAll(async () => {
  site = await startFixtureSite(fidelityRoutes);
  browser = await chromium.launch();
  const userId = await fixture.owner();
  const store = await fixture.store();
  const handler = createHtmlExtractionHandler({
    capture: (lease, options) => capturePage(lease, { ...options, guard: site.guard }),
    fetchCss: site.fetch,
  });
  const job = await submitScrapeJob({
    db: connection.db,
    registry: createHandlerRegistry({ html: handler }),
    userId,
    body: htmlBody(`https://${FIXTURE_HOST}/page`),
  });
  const { loop, controller } = await fixture.startLoop({ handlers: { html: handler }, store });
  await waitFor(
    async () => ["completed", "failed"].includes((await fixture.readJob(job.id)).status),
    { timeoutMs: 90_000 },
  );
  controller.abort();
  await loop.done;
  const row = await fixture.readJob(job.id);
  expect(row.status).toBe("completed");
  metadata = row.metadata;
  const read = async (artifactId: string | undefined) => {
    const artifact = await readOwnedArtifact(connection.db, store, {
      artifactId: artifactId ?? "",
      scrapeId: job.id,
      userId,
    });
    return new TextDecoder().decode(artifact.body);
  };
  previewHtml = await read(metadata.previewHtmlArtifactId);
  exportHtml = await read(metadata.htmlArtifactId);
  frame = await renderPreview(previewHtml);
}, 120_000);

afterAll(async () => {
  await browser.close();
  await site.close();
});

function color(selector: string): Promise<string> {
  return frame.evaluate(
    (target) => getComputedStyle(document.querySelector(target) as Element).color,
    selector,
  );
}

function naturalWidth(selector: string): Promise<number> {
  return frame.evaluate(
    (target) => (document.querySelector(target) as HTMLImageElement).naturalWidth,
    selector,
  );
}

function backgroundImage(selector: string): Promise<string> {
  return frame.evaluate(
    (target) => getComputedStyle(document.querySelector(target) as Element).backgroundImage,
    selector,
  );
}

describe("HTML preview reconstruction", () => {
  it("applies external, inline and imported stylesheets in cascade order", async () => {
    expect(await color("#title")).toBe("rgb(12, 34, 56)");
    expect(await color("#order")).toBe("rgb(0, 10, 0)");
    expect(await color("#order2")).toBe("rgb(1, 1, 1)");
    expect(await color("body")).not.toBe("rgb(255, 0, 0)");
    expect(await color("#import-one")).toBe("rgb(11, 11, 11)");
    expect(await color("#import-two")).toBe("rgb(22, 22, 22)");
    expect(await color("#import-media")).toBe("rgb(33, 33, 33)");
  });

  it("keeps CSSOM, dynamic, adopted and shadow styles", async () => {
    expect(await color("#inserted")).toBe("rgb(44, 44, 44)");
    expect(await color("#appended")).toBe("rgb(55, 55, 55)");
    expect(await color("#adopted")).toBe("rgb(66, 66, 66)");
    const shadow = await frame.evaluate(() => {
      const root = document.querySelector("#host")?.shadowRoot;
      const text = root?.querySelector("#shadow-text");
      const adopted = root?.querySelector("#shadow-adopted");
      return {
        color: text ? getComputedStyle(text).color : null,
        adopted: adopted ? getComputedStyle(adopted).color : null,
        image: (root?.querySelector("#shadow-img") as HTMLImageElement | null)?.naturalWidth ?? 0,
      };
    });
    expect(shadow).toEqual({ color: "rgb(77, 77, 77)", adopted: "rgb(88, 88, 88)", image: 30 });
  });

  it("evaluates media queries at the capture viewport and color scheme", async () => {
    expect(
      await frame.evaluate(
        () => getComputedStyle(document.querySelector("#responsive") as Element).width,
      ),
    ).toBe("321px");
    expect(await color("#scheme")).toBe("rgb(0, 0, 0)");
  });

  it("embeds captured fonts, backgrounds, images and SVG sprites", async () => {
    const fontLoaded = await frame.evaluate(() =>
      [...document.fonts].some((face) => face.family === "FixtureSans" && face.status === "loaded"),
    );
    expect(fontLoaded).toBe(true);
    expect(await backgroundImage("#hero")).toMatch(/^url\("data:image\/svg\+xml/);
    expect(await backgroundImage("#inline-bg")).toMatch(/^url\("data:image\/svg\+xml/);
    expect(await backgroundImage("#import-two")).toMatch(/^url\("data:image\/svg\+xml/);
    expect(await naturalWidth("#plain")).toBe(30);
    expect(await naturalWidth("#density")).toBe(40);
    // A `w` descriptor keeps the capture's density-corrected size (40 / (400/200)).
    expect(await naturalWidth("#sized")).toBe(20);
    expect(await naturalWidth("#picture")).toBe(90);
    expect(await naturalWidth("#lazy")).toBe(33);
    expect(
      await frame.evaluate(
        () => (document.querySelector("#sprite") as SVGGraphicsElement).getBBox().width,
      ),
    ).toBeGreaterThan(0);
    expect(
      await frame.evaluate(() => (document.querySelector("#field") as HTMLInputElement).value),
    ).toBe("typed");
  });

  it("degrades gracefully for missing and oversized resources", async () => {
    expect(await naturalWidth("#missing")).toBe(0);
    expect(await backgroundImage("#big")).toBe("none");
    expect(metadata.preview?.omittedResources).toBeGreaterThanOrEqual(1);
    expect(metadata.preview?.missingResources).toBeGreaterThanOrEqual(1);
    expect(metadata.preview?.source).toBe("snapshot");
  });

  it("neutralizes active content without any network request", async () => {
    expect(previewHtml).not.toMatch(/<script|<noscript|<iframe|http-equiv="refresh"/i);
    expect(previewHtml).not.toMatch(/\son[a-z]+\s*=/i);
    expect(previewHtml).not.toContain("evil.example");
    expect(previewHtml).not.toContain("tracker.example");
    expect(previewHtml).not.toContain("javascript:");
    const state = () =>
      frame.evaluate(() => ({
        url: location.href,
        title: Boolean(document.querySelector("#title")),
      }));
    for (const selector of ["#external", "#anchor", "#script-link"]) {
      await frame.click(selector);
    }
    await frame.page().waitForTimeout(200);
    expect((await state()).url.startsWith("about:srcdoc")).toBe(true);
    expect((await state()).title).toBe(true);
    expect(previewRequests).toEqual([]);
  });

  it("keeps the downloadable document semantics with stylesheets in cascade order", () => {
    expect(exportHtml).toContain('<link rel="stylesheet" href="assets/css/base.css">');
    expect(exportHtml).toContain('<script src="/app.js"></script>');
    expect(exportHtml).not.toContain("data:font/woff2");
    const order = [
      'href="assets/css/base.css"',
      ".order{color:rgb(10,0,0)}",
      ".order{color:rgb(0,10,0)}",
    ];
    const positions = order.map((needle) => exportHtml.indexOf(needle));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(exportHtml).toMatch(/<style data-crawlsel-inline="[^"]*print\.css" media="print">/);
  });
});
