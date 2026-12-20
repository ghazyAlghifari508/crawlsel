import { Worker } from "node:worker_threads";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";

const CRAWL_REGEX_TIMEOUT_MS = 1_000;
const CRAWL_REGEX_MEMORY_MB = 16;
const WORKER_SCRIPT =
  'const { parentPort, workerData } = require("node:worker_threads"); parentPort.postMessage(new RegExp(workerData.pattern).test(workerData.url));';

export class CrawlUrlFilterError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CrawlUrlFilterError";
  }
}

/**
 * Evaluates the user-provided URL filter in an isolated worker with bounded
 * memory and wall-clock time, so a pathological expression cannot block the
 * crawl loop or the worker event loop.
 */
export async function matchesCrawlUrl(
  pattern: string,
  url: string,
  timeoutMs = CRAWL_REGEX_TIMEOUT_MS,
): Promise<boolean> {
  if (!pattern) return true;
  if (pattern.length > SCRAPE_LIMITS.regexChars || url.length > SCRAPE_LIMITS.urlChars) {
    throw new CrawlUrlFilterError("The URL filter or URL exceeds the allowed length.");
  }
  try {
    new RegExp(pattern);
  } catch {
    throw new CrawlUrlFilterError("The URL filter is not a valid regular expression.");
  }
  const { promise, resolve, reject } = Promise.withResolvers<boolean>();
  let settled = false;
  const worker = new Worker(WORKER_SCRIPT, {
    eval: true,
    workerData: { pattern, url },
    resourceLimits: { maxOldGenerationSizeMb: CRAWL_REGEX_MEMORY_MB },
  });
  const finish = (handler: () => void) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    void worker.terminate();
    handler();
  };
  const timer = setTimeout(() => {
    finish(() =>
      reject(new CrawlUrlFilterError("The URL filter exceeded the evaluation time limit.")),
    );
  }, timeoutMs);
  timer.unref?.();
  worker.once("message", (value: unknown) => {
    if (typeof value !== "boolean") {
      finish(() => reject(new CrawlUrlFilterError("The URL filter could not be evaluated.")));
      return;
    }
    finish(() => resolve(value));
  });
  worker.once("error", () => {
    finish(() => reject(new CrawlUrlFilterError("The URL filter could not be evaluated.")));
  });
  worker.once("exit", (code) => {
    if (!settled && code !== 0) {
      finish(() => reject(new CrawlUrlFilterError("The URL filter could not be evaluated.")));
    }
  });
  return promise;
}
