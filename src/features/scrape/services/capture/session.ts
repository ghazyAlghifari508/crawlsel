import type { Browser, Page } from "playwright";
import {
  DESIGN_DETAILED_EVIDENCE_LIMITS,
  DESIGN_EVIDENCE_LIMITS,
  type DesignEvidenceLimits,
} from "~/features/scrape/types/design-evidence";
import {
  SCRAPE_DESKTOP_HEIGHT,
  SCRAPE_DESKTOP_WIDTH,
  SCRAPE_SCREENSHOT_FULL_PAGE_MAX_HEIGHT,
} from "~/features/scrape/types/limits";
import { assessHtmlCapture } from "~/features/scrape/utils/html-capture-assessment";
import { ExtractionError } from "~/lib/errors";
import { type CollectedEvidence, collectVisualEvidence } from "./evidence";
import {
  type GuardedContextOptions,
  type GuardedContextStats,
  guardBrowserContext,
} from "./guard-context";
import { type NavigationResult, navigateAndSettle } from "./navigation";

const MAX_DOM_BYTES = 10_000_000;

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
}

export interface CaptureSessionResult {
  finalUrl: string;
  title: string;
  httpStatus: number;
  resourceLoadTimedOut: boolean;
  html: string;
  screenshot?: Buffer;
  screenshotHeight?: number;
  evidence?: CollectedEvidence;
  stats: GuardedContextStats;
  viewport: { width: number; height: number };
  durationMs: number;
}

function evidenceLimitsFor(detailed: boolean): DesignEvidenceLimits {
  return detailed ? DESIGN_DETAILED_EVIDENCE_LIMITS : DESIGN_EVIDENCE_LIMITS;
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
  if (options.signal?.aborted) {
    throw new ExtractionError("JOB_TIMEOUT");
  }

  const context = await browser.newContext({
    viewport,
    colorScheme: options.colorScheme ?? "no-preference",
    serviceWorkers: "block",
    acceptDownloads: false,
    ignoreHTTPSErrors: false,
  });
  const guarded = await guardBrowserContext(context, {
    ...options.guard,
    ...(options.signal ? { signal: options.signal } : {}),
  });

  try {
    const page = await context.newPage();
    const navigation = await navigateAndSettle(page, {
      url: options.url,
      ...(options.signal ? { signal: options.signal } : {}),
      ...(options.waitMs === undefined ? {} : { waitMs: options.waitMs }),
      ...(options.scrollForLazyContent === undefined
        ? {}
        : { scrollForLazyContent: options.scrollForLazyContent }),
    });
    return await assembleCapture(page, navigation, guarded.stats, viewport, options, startedAt);
  } finally {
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
  const html = await page.content();
  const assessment = assessHtmlCapture(html);
  if (!assessment.hasMeaningfulContent) {
    throw new ExtractionError(
      "NO_ANALYZABLE_CONTENT",
      "The rendered page did not contain analyzable content.",
      {
        failureReason: assessment.reason === "too-small" ? "too-small" : "no-meaningful-content",
      },
    );
  }
  if (Buffer.byteLength(html, "utf8") > MAX_DOM_BYTES) {
    throw new ExtractionError(
      "ARTIFACT_TOO_LARGE",
      "Rendered HTML exceeds the allowed size limit.",
      { failureReason: "artifact-too-large" },
    );
  }
  const title = (await page.title().catch(() => "")).trim();
  const evidence = options.evidence
    ? await collectVisualEvidence(page, evidenceLimitsFor(options.evidence === "detailed"))
    : undefined;
  const screenshot = options.screenshot ? await captureScreenshot(page) : undefined;
  return {
    finalUrl: navigation.finalUrl,
    title,
    httpStatus: navigation.httpStatus,
    resourceLoadTimedOut: navigation.resourceLoadTimedOut,
    html,
    ...(screenshot ? { screenshot: screenshot.body, screenshotHeight: screenshot.height } : {}),
    ...(evidence ? { evidence } : {}),
    stats,
    viewport,
    durationMs: Date.now() - startedAt,
  };
}

async function captureScreenshot(page: Page): Promise<{ body: Buffer; height: number }> {
  const height = Math.min(
    Math.max(
      await page.evaluate(() =>
        Math.ceil(
          Math.max(document.body?.scrollHeight ?? 0, document.documentElement.scrollHeight),
        ),
      ),
      SCRAPE_DESKTOP_HEIGHT,
    ),
    SCRAPE_SCREENSHOT_FULL_PAGE_MAX_HEIGHT,
  );
  const body = await page.screenshot({
    type: "jpeg",
    quality: 80,
    fullPage: height > SCRAPE_DESKTOP_HEIGHT,
    animations: "disabled",
    caret: "hide",
  });
  return { body, height };
}
