import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { scrapeImages } from "~/db/schema";
import { handleArtifactRequest } from "~/features/scrape/services/read/artifact-http";
import { readScrapeDetail } from "~/features/scrape/services/read/detail";
import { captureResult } from "~/features/scrape/tests/html-worker-fixture";
import { gifFile, icoFile, iconBitmap, pngFile } from "~/features/scrape/tests/image-bytes";
import {
  createImageHandler,
  imageBody,
  imageHttpDeps,
  imageWorkerFixture,
} from "~/features/scrape/tests/image-worker-fixture";
import type { RenderedImage } from "~/features/scrape/utils/images/candidates";
import { ExtractionError } from "~/lib/errors";
import type { FetchedAsset } from "~/lib/fetch-html";

const { connection, owner, store, readJob, waitFor, submit, start } = imageWorkerFixture;
const SITE = "https://images.fixture.crawlsel.test";

function asset(url: string, contentType: string, body: Buffer, status = 200): FetchedAsset {
  return { body, status, contentType, finalUrl: url };
}

function element(path: string, source = "img"): RenderedImage {
  return { url: `${SITE}${path}`, source, alt: null, width: null, height: null };
}

async function runJob(input: {
  images: RenderedImage[];
  network: FetchedAsset[];
  responses: Record<string, () => FetchedAsset>;
}) {
  const userId = await owner();
  const fs = await store();
  const requested: string[] = [];
  const policyTargets: string[] = [];
  const handler = createImageHandler({
    capture: async (_browser, options) =>
      captureResult(options.url, {
        images: input.images,
        imageResources: new Map(input.network.map((entry) => [entry.finalUrl, entry])),
      }),
    createPolicy: () => async (target) => {
      policyTargets.push(target);
      return true;
    },
    fetchAsset: async (url) => {
      requested.push(url);
      const respond = input.responses[new URL(url).pathname];
      if (!respond) throw new ExtractionError("WEBSITE_NOT_FOUND");
      return respond();
    },
  });
  const job = await submit(userId, imageBody("/classified"), handler);
  const { loop, controller } = await start(handler, fs);
  await waitFor(async () => ["completed", "failed"].includes((await readJob(job.id)).status), {
    timeoutMs: 30_000,
  });
  controller.abort();
  await loop.done;
  const detail = await readScrapeDetail(connection.db, { scrapeId: job.id, userId });
  return { job: await readJob(job.id), detail, requested, policyTargets, userId, fs };
}

describe("Scrape Images asset classification", () => {
  it("stores icons, ignores beacons and keeps genuine failures accurate", async () => {
    const icon = icoFile([iconBitmap(16, 16), iconBitmap(32, 32)]);
    const beacon = "https://tr.snapchat.com/p?pid=1&ev=PAGE_VIEW";
    const result = await runJob({
      images: [
        element("/favicon.ico", "icon"),
        element("/mislabelled.ico", "icon"),
        element("/broken.ico", "icon"),
        element("/denied.png"),
        element("/slow.png"),
        element("/error-page.jpg"),
      ],
      network: [asset(beacon, "image/gif", gifFile())],
      responses: {
        "/favicon.ico": () => asset(`${SITE}/favicon.ico`, "image/vnd.microsoft.icon", icon),
        "/mislabelled.ico": () =>
          asset(`${SITE}/mislabelled.ico`, "image/vnd.microsoft.icon", pngFile(300, 300)),
        "/broken.ico": () => asset(`${SITE}/broken.ico`, "image/x-icon", icon.subarray(0, 40)),
        "/denied.png": () => asset(`${SITE}/denied.png`, "text/plain", Buffer.from("no"), 403),
        "/slow.png": () => {
          throw new ExtractionError("FETCH_TIMEOUT");
        },
        "/error-page.jpg": () =>
          asset(`${SITE}/error-page.jpg`, "text/html", Buffer.from("<html></html>")),
      },
    });

    expect(result.job).toMatchObject({
      status: "completed",
      metadata: {
        imageOutcome: "partial",
        discoveredImages: 6,
        savedImages: 2,
        failedResources: 4,
        pendingImages: 0,
        excludedCandidates: 1,
        imageExclusionReasons: { "tracking-resource": 1 },
        limitedImages: 0,
      },
    });
    const byPath = new Map(
      result.detail.images.map((image) => [new URL(image.url).pathname, image]),
    );
    expect(byPath.get("/favicon.ico")).toMatchObject({ format: "ico", width: 32, height: 32 });
    expect(byPath.get("/mislabelled.ico")).toMatchObject({ format: "png", width: 300 });
    expect(byPath.get("/broken.ico")?.failureCode).toBe("INVALID_IMAGE");
    expect(byPath.get("/denied.png")).toMatchObject({
      failureCode: "WEBSITE_ACCESS_DENIED",
      httpStatus: 403,
    });
    expect(byPath.get("/slow.png")?.failureCode).toBe("FETCH_TIMEOUT");
    expect(byPath.get("/error-page.jpg")?.failureCode).toBe("INVALID_IMAGE");

    expect([...result.requested, ...result.policyTargets].join()).not.toContain("snapchat");
    expect(JSON.stringify(result.job.metadata)).not.toContain("snapchat");

    const download = await handleArtifactRequest(
      { id: result.detail.id, artifactId: byPath.get("/favicon.ico")?.artifactId ?? "" },
      new Request("http://localhost/api/scrape/x/artifact/y?download=1"),
      imageHttpDeps(result.userId, result.fs),
    );
    expect(download.headers.get("Content-Type")).toBe("image/x-icon");
    expect(download.headers.get("Content-Disposition")).toContain('.ico"');
    expect(Buffer.from(await download.arrayBuffer()).equals(icon)).toBe(true);
  }, 60_000);

  it("reports a page whose only image traffic is tracking as a valid empty result", async () => {
    const result = await runJob({
      images: [],
      network: [asset("https://bat.bing.com/action/0?ti=1", "image/gif", gifFile())],
      responses: {},
    });
    expect(result.job).toMatchObject({
      status: "completed",
      metadata: { imageOutcome: "empty", discoveredImages: 0, excludedCandidates: 1 },
    });
    expect(result.requested).toEqual([]);
  }, 60_000);

  it("leaves confirmed tracking rows out of stored results without changing them", async () => {
    const result = await runJob({
      images: [element("/hero.png")],
      network: [],
      responses: {
        "/hero.png": () => asset(`${SITE}/hero.png`, "image/png", pngFile(640, 480)),
      },
    });
    const legacyRow = {
      scrapeId: result.detail.id,
      userId: result.userId,
      pageUrl: SITE,
      status: "failed" as const,
      failureCode: "WEBSITE_ACCESS_DENIED",
      evidence: { sources: ["network"], alt: null },
    };
    const ambiguous = `${SITE}/collect?cid=1&tid=2`;
    await connection.db.insert(scrapeImages).values([
      { ...legacyRow, url: "https://px.ads.linkedin.com/insight_tag_errors.gif?pid=1" },
      { ...legacyRow, url: ambiguous },
    ]);

    const detail = await readScrapeDetail(connection.db, {
      scrapeId: result.detail.id,
      userId: result.userId,
    });
    expect(detail.images.map((image) => image.url).sort()).toEqual([ambiguous, `${SITE}/hero.png`]);
    const stored = await connection.db
      .select({ id: scrapeImages.id })
      .from(scrapeImages)
      .where(eq(scrapeImages.scrapeId, result.detail.id));
    expect(stored).toHaveLength(3);
  }, 60_000);
});
