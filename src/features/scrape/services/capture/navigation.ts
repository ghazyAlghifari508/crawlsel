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

export interface LazyScrollSummary {
  lazyScrollSteps: number;
  innerScrollContainersScrolled: number;
  mutationWaitMs: number;
}

export interface NavigationResult {
  finalUrl: string;
  httpStatus: number;
  resourceLoadTimedOut: boolean;
  scrollSummary?: LazyScrollSummary;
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

async function scrollForLazyContent(page: Page, signal?: AbortSignal): Promise<LazyScrollSummary> {
  const empty: LazyScrollSummary = {
    lazyScrollSteps: 0,
    innerScrollContainersScrolled: 0,
    mutationWaitMs: 0,
  };
  try {
    const summary = await page.evaluate(async () => {
      // Bounded inner-scroll + MutationObserver idle backoff (clean-room
      // adaptation of SingleFile's lazy-loading technique; max 24 steps, 2.5s cap).
      const maxSteps = 24;
      const deadline = performance.now() + 2500;
      const viewportH = window.innerHeight;
      const viewportW = window.innerWidth;
      let lazyScrollSteps = 0;
      let mutationWaitMs = 0;
      let mutatedSinceCheck = false;
      let observer: MutationObserver | undefined;
      try {
        observer = new MutationObserver(() => {
          mutatedSinceCheck = true;
        });
        observer.observe(document.documentElement, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["src", "srcset", "data-src", "loading", "style", "class"],
        });
      } catch {
        observer = undefined;
      }

      const settle = {
        async wait(baseDelayMs: number) {
          const started = performance.now();
          let delay = baseDelayMs;
          for (let backoff = 0; backoff < 3; backoff += 1) {
            mutatedSinceCheck = false;
            const remaining = deadline - performance.now();
            if (remaining <= 0) break;
            await new Promise((resolve) => setTimeout(resolve, Math.min(delay, remaining)));
            if (!mutatedSinceCheck) break;
            delay = Math.max(40, Math.floor(delay / 2));
          }
          mutationWaitMs += performance.now() - started;
        },
      };

      const innerContainers: Array<{ el: HTMLElement; originalTop: number }> = [];
      const seen = new Set<Element>();
      const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT);
      let checked = 0;
      while (walker.nextNode() && checked < 1500 && innerContainers.length < 4) {
        checked += 1;
        const node = walker.currentNode;
        if (!(node instanceof HTMLElement)) continue;
        if (node === document.body || node === document.documentElement) continue;
        if (seen.has(node)) continue;
        const style = getComputedStyle(node);
        const overflowY = style.overflowY;
        if (overflowY !== "auto" && overflowY !== "scroll" && overflowY !== "overlay") continue;
        const rect = node.getBoundingClientRect();
        if (rect.height < viewportH / 3 || rect.width < viewportW / 3) continue;
        if (node.scrollHeight <= node.clientHeight + 2) continue;
        seen.add(node);
        innerContainers.push({ el: node, originalTop: node.scrollTop });
      }

      const originalWindowY = window.scrollY;
      let innerScrollContainersScrolled = 0;
      try {
        const docStep = Math.max(320, Math.floor(viewportH * 0.8));
        while (lazyScrollSteps < maxSteps && performance.now() < deadline) {
          const before = window.scrollY;
          window.scrollBy(0, docStep);
          lazyScrollSteps += 1;
          await settle.wait(60);
          if (window.scrollY === before && !mutatedSinceCheck) break;
        }
        for (const container of innerContainers) {
          if (lazyScrollSteps >= maxSteps || performance.now() >= deadline) break;
          const step = Math.max(240, Math.floor(container.el.clientHeight * 0.8));
          let advanced = false;
          for (
            let i = 0;
            i < 6 && lazyScrollSteps < maxSteps && performance.now() < deadline;
            i += 1
          ) {
            const before = container.el.scrollTop;
            container.el.scrollTop = Math.min(container.el.scrollHeight, before + step);
            lazyScrollSteps += 1;
            await settle.wait(50);
            if (container.el.scrollTop === before && !mutatedSinceCheck) break;
            advanced = true;
          }
          if (advanced) innerScrollContainersScrolled += 1;
        }
      } finally {
        observer?.disconnect();
        window.scrollTo(0, originalWindowY);
        for (const container of innerContainers) container.el.scrollTop = container.originalTop;
      }
      return {
        lazyScrollSteps,
        innerScrollContainersScrolled,
        mutationWaitMs: Math.round(mutationWaitMs),
      };
    });
    abortIfNeeded(signal);
    return summary;
  } catch {
    if (signal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
    return empty;
  }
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

  let scrollSummary: LazyScrollSummary | undefined;
  if (options.scrollForLazyContent ?? true) {
    scrollSummary = await scrollForLazyContent(page, options.signal);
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
    ...(scrollSummary ? { scrollSummary } : {}),
  };
}
