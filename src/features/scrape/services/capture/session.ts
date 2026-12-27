import type { Browser, BrowserContext, Page } from "playwright";
import {
  DESIGN_DETAILED_EVIDENCE_LIMITS,
  DESIGN_EVIDENCE_LIMITS,
  type DesignEvidenceLimits,
  type ValidatedVisualEvidence,
} from "~/features/scrape/types/design-evidence";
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
import type { RenderedImage } from "~/features/scrape/utils/images/candidates";
import { ExtractionError } from "~/lib/errors";
import { collectVisualEvidence } from "./evidence";
import {
  type GuardedContextOptions,
  type GuardedContextStats,
  guardBrowserContext,
} from "./guard-context";
import { collectPageImages } from "./image-discovery";
import { type NavigationResult, navigateAndSettle } from "./navigation";
import { collectSpriteUrls, type PreviewSnapshot, takePreviewSnapshot } from "./preview-snapshot";
import { inlineIframes, prepareRenderedDom } from "./render-page-helpers";
import { type CapturedResources, recordResource, resourceKey } from "./resources";
import { settleVisualResources } from "./visual-readiness";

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
  iframesInlined?: number;
  iframesSkipped?: number;
  images?: RenderedImage[];
  preview?: PreviewCapture;
  stats: GuardedContextStats;
  viewport: { width: number; height: number };
  durationMs: number;
}

function evidenceLimitsFor(detailed: boolean): DesignEvidenceLimits {
  return detailed ? DESIGN_DETAILED_EVIDENCE_LIMITS : DESIGN_EVIDENCE_LIMITS;
}

function abortCheck(signal?: AbortSignal): void {
  if (signal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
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
  const resources: CapturedResources | null = options.preview ? new Map() : null;
  const guarded = await guardBrowserContext(context, {
    ...options.guard,
    ...(options.signal ? { signal: options.signal } : {}),
    ...(resources
      ? { onAsset: (url, type, asset) => recordResource(resources, url, type, asset) }
      : {}),
  }).catch(async (error: unknown) => {
    options.signal?.removeEventListener("abort", abortContext);
    await context.close().catch(() => undefined);
    abortCheck(options.signal);
    throw error;
  });

  try {
    let page: Page;
    try {
      page = await context.newPage();
    } catch (error) {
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
    );
    if (!resources) return captured;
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
): Promise<CaptureSessionResult> {
  if (options.preview) {
    await settleVisualResources(page, SCRAPE_PREVIEW_LIMITS.settleTimeoutMs);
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
  const images = options.collectImages
    ? await collectPageImages(page, {
        measureResolution: options.collectImages.measureResolution,
        ...(options.signal ? { signal: options.signal } : {}),
      })
    : undefined;
  const evidence = options.evidence
    ? (
        await collectVisualEvidence(
          page,
          evidenceLimitsFor(options.evidence === "detailed"),
          options.colorScheme === "light" || options.colorScheme === "dark"
            ? options.colorScheme
            : "auto",
        )
      ).visualEvidence
    : undefined;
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
    ...(iframesInlined === undefined ? {} : { iframesInlined }),
    ...(iframesSkipped === undefined ? {} : { iframesSkipped }),
    ...(images === undefined ? {} : { images }),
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
