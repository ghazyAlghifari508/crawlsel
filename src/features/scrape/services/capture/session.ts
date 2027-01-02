import type { Browser, BrowserContext, Page } from "playwright";
import type { ValidatedVisualEvidence } from "~/features/scrape/types/design-evidence";
import type { DesignVisualCapture } from "~/features/scrape/types/design-visual";
import {
  SCRAPE_ARTIFACT_LIMITS,
  SCRAPE_DESKTOP_HEIGHT,
  SCRAPE_DESKTOP_WIDTH,
  SCRAPE_PREVIEW_LIMITS,
  SCRAPE_SCREENSHOT_FULL_PAGE_MAX_HEIGHT,
} from "~/features/scrape/types/limits";
import {
  assessHtmlCapture,
  classifyEmptyCapture,
  htmlCaptureFailureMessage,
} from "~/features/scrape/utils/html-capture-assessment";
import type { ImageSkipCounts, RenderedImage } from "~/features/scrape/utils/images/candidates";
import { ExtractionError } from "~/lib/errors";
import { captureDesignSessionEvidence } from "./design-visual";
import {
  type GuardedContextOptions,
  type GuardedContextStats,
  guardBrowserContext,
} from "./guard-context";
import { collectPageImagesDetailed } from "./image-discovery";
import { type NavigationResult, navigateAndSettle } from "./navigation";
import { collectSpriteUrls, type PreviewSnapshot, takePreviewSnapshot } from "./preview-snapshot";
import { inlineIframes, prepareRenderedDom } from "./render-page-helpers";
import {
  type CapturedResources,
  recordImageResource,
  recordResource,
  resourceKey,
} from "./resources";
import { settleVisualResources, type VisualReadinessSummary } from "./visual-readiness";

const MAX_DOM_BYTES = SCRAPE_ARTIFACT_LIMITS.html;

export interface CaptureSessionOptions {
  url: string;
  signal?: AbortSignal;
  waitMs?: number;
  viewport?: { width: number; height: number };
  colorScheme?: "light" | "dark" | "no-preference";
  guard?: Omit<GuardedContextOptions, "signal">;
  screenshot?: boolean;
  evidence?: "standard" | "detailed";
  provider?: "local" | "cloudflare" | "unknown";
  designVisual?: boolean;
  scrollForLazyContent?: boolean;
  /** Serialize live CSSOM, canvas and form state before reading the DOM. */
  prepareDom?: boolean;
  /** Inline permitted same-origin iframe content as `srcdoc`. */
  includeIframes?: boolean;
  /** Collect bounded image candidates from the rendered page. */
  collectImages?: { measureResolution: boolean };
  /** Keep loaded visual resources and snapshot the document for the preview. */
  preview?: boolean;
}

interface PreviewCapture {
  /** Absent when serialization failed; `snapshotError` explains why. */
  snapshot?: PreviewSnapshot;
  snapshotError?: string;
  resources: CapturedResources;
}

export interface CaptureSessionResult {
  finalUrl: string;
  title: string;
  httpStatus: number;
  resourceLoadTimedOut: boolean;
  html: string;
  screenshot?: Buffer;
  screenshotHeight?: number;
  evidence?: ValidatedVisualEvidence;
  designVisual?: DesignVisualCapture;
  iframesInlined?: number;
  iframesSkipped?: number;
  images?: RenderedImage[];
  imageDiscoverySkipped?: ImageSkipCounts;
  /** Successful image responses observed during capture for safe reuse. */
  imageResources?: CapturedResources;
  preview?: PreviewCapture;
  stats: GuardedContextStats;
  viewport: { width: number; height: number };
  durationMs: number;
}

function abortCheck(signal?: AbortSignal): void {
  if (signal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
}

/**
 * Playwright 1.62.0 can leave `context.newPage()` or `guardBrowserContext()`
 * pending indefinitely when `context.close()` runs concurrently on abort.
 * Racing setup calls against `signal` guarantees timely cancellation and cleanup.
 */
async function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    void promise.catch(() => undefined);
    throw new ExtractionError("JOB_TIMEOUT");
  }
  let onAbort = () => {};
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(new ExtractionError("JOB_TIMEOUT"));
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    return await Promise.race([promise, aborted]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

export async function capturePage(
  browser: Browser,
  options: CaptureSessionOptions,
): Promise<CaptureSessionResult> {
  const startedAt = Date.now();
  const viewport = options.viewport ?? {
    width: SCRAPE_DESKTOP_WIDTH,
    height: SCRAPE_DESKTOP_HEIGHT,
  };
  abortCheck(options.signal);

  let context: BrowserContext;
  try {
    context = await browser.newContext({
      viewport,
      colorScheme: options.colorScheme ?? "no-preference",
      serviceWorkers: "block",
      acceptDownloads: false,
      ignoreHTTPSErrors: false,
    });
  } catch (error) {
    abortCheck(options.signal);
    throw new ExtractionError("CAPTURE_FAILED", "The browser context could not be created.", {
      cause: error,
      failureReason: "browser-init",
    });
  }
  const abortContext = () => {
    void context.close().catch(() => undefined);
  };
  options.signal?.addEventListener("abort", abortContext, { once: true });
  const resources: CapturedResources | null =
    options.preview || options.collectImages ? new Map() : null;
  const guardPromise = guardBrowserContext(context, {
    ...options.guard,
    ...(options.signal ? { signal: options.signal } : {}),
    ...(resources
      ? {
          onAsset: (url, type, asset) =>
            options.preview
              ? recordResource(resources, url, type, asset)
              : recordImageResource(resources, url, type, asset),
        }
      : {}),
  });
  void guardPromise.catch(() => undefined);
  const guarded = await raceWithAbort(guardPromise, options.signal).catch(
    async (error: unknown) => {
      options.signal?.removeEventListener("abort", abortContext);
      await context.close().catch(() => undefined);
      abortCheck(options.signal);
      throw error;
    },
  );

  try {
    let page: Page;
    let pageAborted = false;
    try {
      const pagePromise = context.newPage();
      void pagePromise
        .then((latePage) => {
          if (pageAborted) return latePage.close().catch(() => undefined);
          return undefined;
        })
        .catch(() => undefined);
      page = await raceWithAbort(pagePromise, options.signal);
    } catch (error) {
      pageAborted = true;
      abortCheck(options.signal);
      throw new ExtractionError("CAPTURE_FAILED", "The capture page could not be opened.", {
        cause: error,
        failureReason: "browser-init",
      });
    }
    const navigation = await navigateAndSettle(page, {
      url: options.url,
      ...(options.signal ? { signal: options.signal } : {}),
      ...(options.waitMs === undefined ? {} : { waitMs: options.waitMs }),
      ...(options.scrollForLazyContent === undefined
        ? {}
        : { scrollForLazyContent: options.scrollForLazyContent }),
    });
    abortCheck(options.signal);
    const captured = await assembleCapture(
      page,
      navigation,
      guarded.stats,
      viewport,
      options,
      startedAt,
      resources,
    );
    if (!options.preview || !resources) return captured;
    // Last step: the snapshot rewrites the live document.
    const preview = await snapshotPreview(page, resources, options.signal);
    return { ...captured, preview, durationMs: Date.now() - startedAt };
  } finally {
    options.signal?.removeEventListener("abort", abortContext);
    await guarded.dispose();
  }
}

async function assembleCapture(
  page: Page,
  navigation: NavigationResult,
  stats: GuardedContextStats,
  viewport: { width: number; height: number },
  options: CaptureSessionOptions,
  startedAt: number,
  resources: CapturedResources | null,
): Promise<CaptureSessionResult> {
  let readinessSummary: VisualReadinessSummary | undefined;
  if (options.preview || options.collectImages || options.evidence) {
    readinessSummary = await settleVisualResources(
      page,
      SCRAPE_PREVIEW_LIMITS.settleTimeoutMs,
      options.evidence && !options.preview && !options.collectImages ? 100 : undefined,
    );
    abortCheck(options.signal);
  }
  if (options.prepareDom) {
    await prepareRenderedDom(page);
  }
  abortCheck(options.signal);
  let html: string;
  try {
    html = await page.content();
  } catch (error) {
    abortCheck(options.signal);
    throw new ExtractionError("CAPTURE_FAILED", "The rendered DOM could not be read.", {
      cause: error,
      failureReason: "page-content",
    });
  }
  let iframesInlined: number | undefined;
  let iframesSkipped: number | undefined;
  if (options.includeIframes) {
    const iframeResult = await inlineIframes(page, html, { includeIframes: true });
    html = iframeResult.html;
    iframesInlined = iframeResult.inlined;
    iframesSkipped = iframeResult.skipped;
  }
  if (Buffer.byteLength(html, "utf8") > MAX_DOM_BYTES) {
    throw new ExtractionError(
      "ARTIFACT_TOO_LARGE",
      "Rendered HTML exceeds the allowed size limit.",
      { failureReason: "artifact-too-large" },
    );
  }
  const assessment = assessHtmlCapture(html);
  if (!assessment.hasMeaningfulContent) {
    const classification = classifyEmptyCapture({
      reason: assessment.reason,
      resourceLoadTimedOut: navigation.resourceLoadTimedOut,
      captureAssetFailures: stats.assetFailures,
    });
    throw new ExtractionError(classification.code, htmlCaptureFailureMessage(assessment), {
      failureReason: classification.failureReason,
    });
  }
  const title = (await page.title().catch(() => "")).trim();
  const discoveredImages = options.collectImages
    ? await collectPageImagesDetailed(page, {
        measureResolution: options.collectImages.measureResolution,
        ...(options.signal ? { signal: options.signal } : {}),
      })
    : undefined;
  const images = discoveredImages?.images;
  const imageDiscoverySkipped = discoveredImages?.skipped;
  const designResult = options.evidence
    ? await captureDesignSessionEvidence(page, {
        depth: options.evidence,
        colorScheme:
          options.colorScheme === "light" || options.colorScheme === "dark"
            ? options.colorScheme
            : "auto",
        ...(options.provider ? { provider: options.provider } : {}),
        ...(options.designVisual === undefined ? {} : { designVisual: options.designVisual }),
        readiness: {
          domContentLoaded: true,
          networkIdleTimedOut: navigation.resourceLoadTimedOut,
          ...(navigation.scrollSummary ?? {}),
          ...(readinessSummary ?? {}),
        },
      })
    : undefined;
  const evidence = designResult?.evidence;
  const designVisual = designResult?.designVisual;
  abortCheck(options.signal);
  let screenshot: { body: Buffer; height: number } | undefined;
  if (options.screenshot) {
    try {
      screenshot = await captureScreenshot(page, viewport);
    } catch (error) {
      abortCheck(options.signal);
      void error;
      // Best-effort optional evidence: a failed snapshot never fails a capture.
    }
  }
  return {
    finalUrl: navigation.finalUrl,
    title,
    httpStatus: navigation.httpStatus,
    resourceLoadTimedOut: navigation.resourceLoadTimedOut,
    html,
    ...(screenshot ? { screenshot: screenshot.body, screenshotHeight: screenshot.height } : {}),
    ...(evidence ? { evidence } : {}),
    ...(designVisual ? { designVisual } : {}),
    ...(iframesInlined === undefined ? {} : { iframesInlined }),
    ...(iframesSkipped === undefined ? {} : { iframesSkipped }),
    ...(images === undefined ? {} : { images }),
    ...(imageDiscoverySkipped === undefined ? {} : { imageDiscoverySkipped }),
    ...(options.collectImages && resources ? { imageResources: resources } : {}),
    stats,
    viewport,
    durationMs: Date.now() - startedAt,
  };
}

async function snapshotPreview(
  page: Page,
  resources: CapturedResources,
  signal?: AbortSignal,
): Promise<PreviewCapture> {
  try {
    const sprites: Record<string, string> = {};
    for (const url of await collectSpriteUrls(page)) {
      const asset = resources.get(resourceKey(url));
      if (asset && asset.body.length <= SCRAPE_PREVIEW_LIMITS.imageBytes) {
        sprites[url] = asset.body.toString("utf8");
      }
    }
    const marker = `__cs${crypto.randomUUID().replaceAll("-", "")}_`;
    return { snapshot: await takePreviewSnapshot(page, { marker, sprites }), resources };
  } catch (error) {
    abortCheck(signal);
    const message = error instanceof Error ? error.message.slice(0, 300) : "unknown";
    return { resources, snapshotError: message };
  }
}

async function captureScreenshot(
  page: Page,
  viewport: { width: number; height: number },
): Promise<{ body: Buffer; height: number }> {
  const pageHeight = await page
    .evaluate(() =>
      Math.ceil(Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0)),
    )
    .catch(() => 0);
  const fullPage =
    pageHeight > viewport.height && pageHeight <= SCRAPE_SCREENSHOT_FULL_PAGE_MAX_HEIGHT;
  const height = Math.min(
    Math.max(pageHeight || viewport.height, viewport.height),
    SCRAPE_SCREENSHOT_FULL_PAGE_MAX_HEIGHT,
  );
  const body = await page.screenshot({
    type: "jpeg",
    quality: fullPage ? 80 : 85,
    ...(fullPage ? { fullPage: true } : {}),
    animations: "disabled",
    caret: "hide",
  });
  return { body, height };
}
