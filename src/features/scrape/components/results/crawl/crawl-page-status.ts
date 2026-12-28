import { copy } from "~/config/copy";
import type { CrawlPageStatus } from "~/features/scrape/types/crawl";

export function crawlStatusText(status: CrawlPageStatus): string {
  return copy.crawlResult.status[status];
}
