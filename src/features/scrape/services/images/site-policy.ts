import { hasApplicableCrawlDelay, robotsAllows } from "~/features/scrape/utils/robots";
import { ROBOTS_MAX_BYTES } from "~/lib/constants";
import {
  ExtractionError,
  extractionErrorCodeForHttpStatus,
  parseRetryAfterSeconds,
} from "~/lib/errors";
import { type FetchAssetOptions, type FetchedAsset, fetchAsset } from "~/lib/fetch-html";

type RobotsLoader = (
  url: string,
  redirects?: number,
  options?: FetchAssetOptions,
) => Promise<FetchedAsset>;

export function createSitePolicy(signal?: AbortSignal, load: RobotsLoader = fetchAsset) {
  const origins = new Map<string, Promise<string>>();
  return async (target: string): Promise<boolean> => {
    const url = new URL(target);
    let rules = origins.get(url.origin);
    if (!rules) {
      rules = load(`${url.origin}/robots.txt`, 0, {
        signal,
        maxBytes: ROBOTS_MAX_BYTES,
        allowUrl: (redirect) => {
          try {
            const protocol = new URL(redirect).protocol;
            return protocol === "http:" || protocol === "https:";
          } catch {
            return false;
          }
        },
      }).then((result) => {
        // RFC 9309 § 2.3.1.3: non-429 4xx on /robots.txt means no rules are published.
        if (result.status >= 400 && result.status < 500 && result.status !== 429) {
          return "";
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
        if (hasApplicableCrawlDelay(content)) {
          throw new ExtractionError(
            "ASSET_FETCH_FAILED",
            "Resource retrieval does not support this site's crawl delay yet.",
          );
        }
        return content;
      });
      origins.set(url.origin, rules);
    }
    if (!robotsAllows(await rules, `${url.pathname}${url.search}`)) {
      throw new ExtractionError(
        "WEBSITE_ACCESS_DENIED",
        "Resource retrieval is disallowed by robots.txt.",
      );
    }
    return true;
  };
}
