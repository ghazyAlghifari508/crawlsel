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

async function waitWithSignal(page: Page, waitMs: number, signal?: AbortSignal): Promise<void> {
  if (waitMs <= 0) return;
  abortIfNeeded(signal);
  if (!signal) {
    await page.waitForTimeout(waitMs);
    return;
  }
  const { promise: aborted, reject } = Promise.withResolvers<never>();
  const onAbort = () => reject(new ExtractionError("JOB_TIMEOUT"));
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    await Promise.race([page.waitForTimeout(waitMs), aborted]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
  abortIfNeeded(signal);
}

async function boundedIdleWait(
  page: Page,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<boolean> {
  try {
    await page.waitForLoadState("networkidle", { timeout: timeoutMs });
    return false;
  } catch (error) {
    if (signal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
    return isTimeoutError(error);
  }
}

async function scrollForLazyContent(page: Page, signal?: AbortSignal): Promise<void> {
  try {
    await page.evaluate(async () => {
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
    });
  } catch {
    if (signal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
  }
  abortIfNeeded(signal);
}

const BROWSER_DISCONNECT_PATTERN =
  /target (?:page, context or browser )?has been closed|browser (?:has been )?closed|connection closed|session closed/i;

function isDisconnectError(page: Page, error: unknown): boolean {
  if (page.isClosed()) return true;
  if (!(error instanceof Error)) return false;
  return BROWSER_DISCONNECT_PATTERN.test(error.message);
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
    if (options.signal?.aborted) {
      throw new ExtractionError("JOB_TIMEOUT");
    }
    if (isTimeoutError(error)) {
      throw new ExtractionError("WEBSITE_NAVIGATION_TIMEOUT", undefined, { cause: error });
    }
    if (isDisconnectError(page, error)) {
      throw new ExtractionError(
        "CAPTURE_FAILED",
        "The browser disconnected while loading the page.",
        { cause: error, failureReason: "browser-disconnect" },
      );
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
    options.signal,
  );
  abortIfNeeded(options.signal);

  if (options.scrollForLazyContent ?? true) {
    await scrollForLazyContent(page, options.signal);
    const scrolledTimeout = await boundedIdleWait(
      page,
      SCRAPE_POST_SCROLL_IDLE_TIMEOUT_MS,
      options.signal,
    );
    resourceLoadTimedOut ||= scrolledTimeout;
  }
  await waitWithSignal(page, SCRAPE_SETTLE_MS, options.signal);
  const waitMs = Math.min(Math.max(options.waitMs ?? 0, 0), 10_000);
  await waitWithSignal(page, waitMs, options.signal);
  abortIfNeeded(options.signal);

  return {
    finalUrl: page.url(),
    httpStatus: status,
    resourceLoadTimedOut,
  };
}
