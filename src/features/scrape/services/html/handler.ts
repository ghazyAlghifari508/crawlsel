import type { Browser } from "playwright";
import type { ScrapeMetadata } from "~/db/schema";
import { deleteArtifact, writeArtifact } from "~/features/scrape/services/artifacts/service";
import type {
  CaptureSessionOptions,
  CaptureSessionResult,
} from "~/features/scrape/services/capture/session";
import { capturePage } from "~/features/scrape/services/capture/session";
import { buildPreviewDocument } from "~/features/scrape/services/html/preview-document";
import type { ExtractionHandler } from "~/features/scrape/services/jobs/handlers";
import { SCRAPE_ARTIFACT_LIMITS } from "~/features/scrape/types/limits";
import { parseScrapeRequest, type ScrapeRequest } from "~/features/scrape/types/request";
import type { PreviewReport } from "~/features/scrape/types/results";
import { ExtractionError } from "~/lib/errors";
import {
  type CssFetcher,
  extractPageTitle,
  normalizePageTitle,
  prepareHtmlDocument,
} from "./document";
import { sanitizePreviewHtml } from "./preview";

export interface HtmlExtractionDependencies {
  /** Test seam: delegates to the same guarded capture session with a fixture policy. */
  capture?: (browser: Browser, options: CaptureSessionOptions) => Promise<CaptureSessionResult>;
  /** Test seam for stylesheet retrieval through the shared transport. */
  fetchCss?: CssFetcher;
  /** Test seam for deterministic preview-preparation failure coverage. */
  preparePreview?: (html: string) => string;
}

type HtmlRequest = Extract<ScrapeRequest, { mode: "html" }>;

function parseHtmlRequest(raw: unknown): HtmlRequest {
  const request = parseScrapeRequest(raw);
  if (request.mode !== "html") {
    throw new ExtractionError("INVALID_REQUEST", "The job request is not an HTML extraction.");
  }
  return request;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 300) : "unknown";
}

function isLeaseLost(error: unknown): boolean {
  return error instanceof ExtractionError && error.failureReason === "lease-lost";
}

function abortCheck(signal: AbortSignal): void {
  if (signal.aborted) throw new ExtractionError("JOB_TIMEOUT");
}

function isJpeg(body: Uint8Array): boolean {
  return body.byteLength > 3 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff;
}

/**
 * Scrape HTML handler: navigates through the shared guarded capture session,
 * prepares the downloadable source document and a separate safe preview, and
 * persists owner-scoped artifacts under the fenced job lifecycle.
 */
export function createHtmlExtractionHandler(
  deps: HtmlExtractionDependencies = {},
): ExtractionHandler {
  const capture = deps.capture ?? capturePage;
  const preparePreview = deps.preparePreview ?? sanitizePreviewHtml;

  return async (context) => {
    const request = parseHtmlRequest(context.scrape.request);
    const { db, scrape, claim, signal, updater, artifacts: store } = context;
    abortCheck(signal);
    await updater({
      status: "capturing",
      metadata: {
        activity: "Opening the page and capturing the rendered DOM",
        attempt: Math.max(1, scrape.jobAttempts),
      },
    });

    const lease = await context.acquireBrowser();
    const storedArtifactIds: string[] = [];
    let finalized = false;

    try {
      abortCheck(signal);
      const captureOptions: CaptureSessionOptions = {
        url: request.url,
        waitMs: request.settings.waitMs,
        signal,
        screenshot: true,
        prepareDom: true,
        includeIframes: request.settings.includeIframes,
        preview: true,
      };
      const captured = await capture(lease.browser, captureOptions);
      abortCheck(signal);

      await updater({
        status: "extracting",
        metadata: {
          activity: "Preparing the HTML document and preview",
          finalUrl: captured.finalUrl,
          capturedAt: new Date().toISOString(),
          viewport: captured.viewport,
          responseReceived: captured.httpStatus > 0,
          ...(captured.httpStatus > 0 ? { httpStatus: captured.httpStatus } : {}),
          resourceLoadTimedOut: captured.resourceLoadTimedOut,
          assetFetchFailures: captured.stats.assetFailures,
          ...(captured.iframesInlined === undefined
            ? {}
            : { iframesInlined: captured.iframesInlined }),
          ...(captured.iframesSkipped === undefined
            ? {}
            : { iframesSkipped: captured.iframesSkipped }),
        },
      });

      const fullHtml = await prepareHtmlDocument(captured.html, captured.finalUrl, {
        signal,
        ...(deps.fetchCss ? { fetchCss: deps.fetchCss } : {}),
        ...(captured.preview ? { resources: captured.preview.resources } : {}),
      });
      abortCheck(signal);
      const htmlBytes = Buffer.byteLength(fullHtml, "utf8");
      if (htmlBytes > SCRAPE_ARTIFACT_LIMITS.html) {
        throw new ExtractionError(
          "ARTIFACT_TOO_LARGE",
          "Prepared HTML exceeds the allowed artifact size.",
          { failureReason: "artifact-too-large" },
        );
      }
      const title =
        normalizePageTitle(captured.title) ?? normalizePageTitle(extractPageTitle(fullHtml));

      let previewHtml: string | undefined;
      let previewReport: PreviewReport | undefined;
      try {
        const capture = captured.preview;
        const built = capture?.snapshot
          ? buildPreviewDocument(capture.snapshot, capture.resources)
          : null;
        if (!built) {
          context.log("preview snapshot unavailable; sanitizing the source document", {
            scrapeId: scrape.id,
            error: capture?.snapshotError ?? "no snapshot",
          });
        }
        const candidate = preparePreview(built?.html ?? fullHtml);
        if (Buffer.byteLength(candidate, "utf8") <= SCRAPE_ARTIFACT_LIMITS.preview_html) {
          previewHtml = candidate;
          previewReport = built?.report ?? { source: "source-fallback" };
        } else {
          context.log("preview preparation skipped: preview exceeds size limit", {
            scrapeId: scrape.id,
          });
        }
      } catch (error) {
        context.log("preview preparation failed; continuing with source HTML", {
          scrapeId: scrape.id,
          error: errorMessage(error),
        });
      }

      const metadata: Partial<ScrapeMetadata> = {
        activity: "Storing the extracted artifacts",
        htmlBytes,
        ...(previewHtml === undefined
          ? {}
          : { previewHtmlBytes: Buffer.byteLength(previewHtml, "utf8") }),
        ...(previewReport === undefined ? {} : { preview: previewReport }),
      };
      await updater({
        status: "saving",
        ...(title === null ? {} : { columns: { title } }),
        metadata,
      });
      abortCheck(signal);

      const encoder = new TextEncoder();
      const htmlArtifact = await writeArtifact(db, store, {
        userId: scrape.userId,
        scrapeId: scrape.id,
        kind: "html",
        contentType: "text/html; charset=utf-8",
        body: encoder.encode(fullHtml),
        claim,
      });
      storedArtifactIds.push(htmlArtifact.id);

      let previewHtmlArtifactId: string | undefined;
      if (previewHtml !== undefined) {
        try {
          const previewArtifact = await writeArtifact(db, store, {
            userId: scrape.userId,
            scrapeId: scrape.id,
            kind: "preview_html",
            contentType: "text/html; charset=utf-8",
            body: encoder.encode(previewHtml),
            claim,
          });
          storedArtifactIds.push(previewArtifact.id);
          previewHtmlArtifactId = previewArtifact.id;
        } catch (error) {
          if (isLeaseLost(error)) throw error;
          context.log("preview artifact could not be stored; continuing with source HTML", {
            scrapeId: scrape.id,
            error: errorMessage(error),
          });
        }
      }

      let screenshotArtifactId: string | undefined;
      if (captured.screenshot && isJpeg(captured.screenshot)) {
        try {
          const screenshotArtifact = await writeArtifact(db, store, {
            userId: scrape.userId,
            scrapeId: scrape.id,
            kind: "screenshot",
            contentType: "image/jpeg",
            body: new Uint8Array(captured.screenshot),
            claim,
          });
          storedArtifactIds.push(screenshotArtifact.id);
          screenshotArtifactId = screenshotArtifact.id;
        } catch (error) {
          if (isLeaseLost(error)) throw error;
          context.log("screenshot artifact could not be stored", {
            scrapeId: scrape.id,
            error: errorMessage(error),
          });
        }
      }

      abortCheck(signal);
      const completed = await updater.complete({
        htmlArtifactId: htmlArtifact.id,
        ...(previewHtmlArtifactId === undefined ? {} : { previewHtmlArtifactId }),
        ...(screenshotArtifactId === undefined ? {} : { screenshotArtifactId }),
      });
      if (!completed) {
        throw new ExtractionError("STORAGE_FAILED", "Job lease is no longer valid.", {
          failureReason: "lease-lost",
        });
      }
      finalized = true;
    } catch (error) {
      if (!finalized) {
        for (const artifactId of storedArtifactIds) {
          await deleteArtifact(db, store, { artifactId, userId: scrape.userId }).catch(
            () => undefined,
          );
        }
      }
      throw error;
    }
  };
}

export const htmlExtractionHandler = createHtmlExtractionHandler();
