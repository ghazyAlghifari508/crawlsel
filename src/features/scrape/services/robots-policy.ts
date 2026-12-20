import { crawlDelaySeconds } from "~/features/scrape/utils/robots";
import { ROBOTS_MAX_BYTES } from "~/lib/constants";
import {
  ExtractionError,
  extractionErrorCodeForHttpStatus,
  parseRetryAfterSeconds,
} from "~/lib/errors";
import { type FetchAssetOptions, type FetchedAsset, fetchAsset } from "~/lib/fetch-html";

export type RobotsFetcher = (
  url: string,
  redirects?: number,
  options?: FetchAssetOptions,
) => Promise<FetchedAsset>;

export interface RobotsDocument {
  content: string;
  crawlDelaySeconds: number;
}

/**
 * One loader for robots.txt per origin. Non-429 4xx responses mean no rules
 * are published (RFC 9309 § 2.3.1.3); 429/5xx and invalid policy formats fail
 * closed. Redirects must stay on the same origin, and the parsed crawl delay
 * is returned for the caller to honor or reject according to its policy.
 */
export function createRobotsLoader(signal?: AbortSignal, load: RobotsFetcher = fetchAsset) {
  const origins = new Map<string, Promise<RobotsDocument>>();
  return (origin: string): Promise<RobotsDocument> => {
    const cached = origins.get(origin);
    if (cached) return cached;
    const pending = load(`${origin}/robots.txt`, 0, {
      signal,
      maxBytes: ROBOTS_MAX_BYTES,
      allowUrl: (redirect) => {
        try {
          return new URL(redirect).origin === origin;
        } catch {
          return false;
        }
      },
    }).then((result) => {
      if (result.status >= 400 && result.status < 500 && result.status !== 429) {
        return { content: "", crawlDelaySeconds: 0 };
      }
      if (result.status !== 200) {
        throw new ExtractionError(
          extractionErrorCodeForHttpStatus(result.status),
          "The robots.txt policy could not be retrieved.",
          {
            httpStatus: result.status,
            retryAfterSeconds: parseRetryAfterSeconds(result.retryAfter),
          },
        );
      }
      if (!/^text\/plain\b/i.test(result.contentType)) {
        throw new ExtractionError(
          "ASSET_FETCH_FAILED",
          "The robots.txt policy format could not be verified.",
        );
      }
      const content = result.body.toString("utf8");
      if (/<html\b/i.test(content)) {
        throw new ExtractionError(
          "WEBSITE_BLOCKED",
          "The robots.txt response is not a valid rules document.",
        );
      }
      return { content, crawlDelaySeconds: crawlDelaySeconds(content) };
    });
    origins.set(origin, pending);
    return pending;
  };
}
