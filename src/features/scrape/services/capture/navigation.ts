import type { Page, Response } from "playwright";
import {
  SCRAPE_NAVIGATION_TIMEOUT_MS,
  SCRAPE_NETWORK_IDLE_TIMEOUT_MS,
  SCRAPE_POST_SCROLL_IDLE_TIMEOUT_MS,
  SCRAPE_SETTLE_MS,
} from "~/features/scrape/types/limits";
import {
  classifyNavigationFailure,
  isTimeoutError,
} from "~/features/scrape/utils/html-capture-assessment";
import { ExtractionError } from "~/lib/errors";

export interface NavigationOptions {
  url: string;
  waitMs?: number;
  signal?: AbortSignal;
  navigationTimeoutMs?: number;
  networkIdleTimeoutMs?: number;
  scrollForLazyContent?: boolean;
}

export interface NavigationResult {
  finalUrl: string;
  httpStatus: number;
  resourceLoadTimedOut: boolean;
}

function abortIfNeeded(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new ExtractionError("JOB_TIMEOUT");
  }
}

async function boundedIdleWait(page: Page, timeoutMs: number): Promise<boolean> {
  try {
    await page.waitForLoadState("networkidle", { timeout: timeoutMs });
    return false;
  } catch (error) {
    return isTimeoutError(error);
  }
}

async function scrollForLazyContent(page: Page): Promise<void> {
  await page
    .evaluate(async () => {
      const step = Math.max(320, Math.floor(window.innerHeight * 0.8));
      const maxScrolls = 24;
      let scrolled = 0;
      while (scrolled < maxScrolls) {
        const before = window.scrollY;
        window.scrollBy(0, step);
        await new Promise((resolve) => setTimeout(resolve, 60));
        scrolled += 1;
        if (window.scrollY === before) break;
      }
      window.scrollTo(0, 0);
    })
    .catch(() => undefined);
}

export async function navigateAndSettle(
  page: Page,
  options: NavigationOptions,
): Promise<NavigationResult> {
  abortIfNeeded(options.signal);
  let response: Response | null;
  let resourceLoadTimedOut = false;
  try {
    response = await page.goto(options.url, {
      waitUntil: "domcontentloaded",
      timeout: options.navigationTimeoutMs ?? SCRAPE_NAVIGATION_TIMEOUT_MS,
    });
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new ExtractionError("WEBSITE_NAVIGATION_TIMEOUT", undefined, { cause: error });
    }
    throw new ExtractionError("WEBSITE_BLOCKED", undefined, { cause: error });
  }
  abortIfNeeded(options.signal);

  const status = response?.status() ?? 0;
  const failure = classifyNavigationFailure({ timedOut: false, status });
  if (failure) {
    throw new ExtractionError(failure, undefined, {
      httpStatus: status,
      ...(page.url() ? { finalUrl: page.url() } : {}),
    });
  }

  resourceLoadTimedOut = await boundedIdleWait(
    page,
    options.networkIdleTimeoutMs ?? SCRAPE_NETWORK_IDLE_TIMEOUT_MS,
  );
  abortIfNeeded(options.signal);

  if (options.scrollForLazyContent ?? true) {
    await scrollForLazyContent(page);
    const scrolledTimeout = await boundedIdleWait(page, SCRAPE_POST_SCROLL_IDLE_TIMEOUT_MS);
    resourceLoadTimedOut ||= scrolledTimeout;
  }
  await page.waitForTimeout(SCRAPE_SETTLE_MS);
  const waitMs = Math.min(Math.max(options.waitMs ?? 0, 0), 10_000);
  if (waitMs > 0) {
    await page.waitForTimeout(waitMs);
  }
  abortIfNeeded(options.signal);

  return {
    finalUrl: page.url(),
    httpStatus: status,
    resourceLoadTimedOut,
  };
}
