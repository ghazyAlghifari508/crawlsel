import { createRobotsLoader } from "~/features/scrape/services/robots-policy";
import { robotsAllows } from "~/features/scrape/utils/robots";
import { ExtractionError } from "~/lib/errors";
import { type FetchAssetOptions, type FetchedAsset, fetchAsset } from "~/lib/fetch-html";
import { parseAndValidateFormat } from "~/lib/url-validator";

type RobotsLoader = (
  url: string,
  redirects?: number,
  options?: FetchAssetOptions,
) => Promise<FetchedAsset>;

export function createSitePolicy(signal?: AbortSignal, load: RobotsLoader = fetchAsset) {
  const loadRobots = createRobotsLoader(signal, load);
  return async (target: string): Promise<boolean> => {
    // Reject malformed, non-HTTP(S), credentialed, or private literal targets
    // before making any robots.txt request.
    const url = parseAndValidateFormat(target);
    const policy = await loadRobots(url.origin);
    if (policy.crawlDelaySeconds > 0) {
      throw new ExtractionError(
        "ASSET_FETCH_FAILED",
        "Resource retrieval does not support this site's crawl delay yet.",
      );
    }
    if (!robotsAllows(policy.content, `${url.pathname}${url.search}`)) {
      throw new ExtractionError(
        "WEBSITE_ACCESS_DENIED",
        "Resource retrieval is disallowed by robots.txt.",
      );
    }
    return true;
  };
}
