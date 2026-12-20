import { copy } from "~/config/copy";
import type { CrawlPageStatus } from "~/features/scrape/types/crawl";

export function crawlStatusMark(status: CrawlPageStatus): string {
  if (status === "completed") return "✓";
  if (status === "failed") return "!";
  if (status === "skipped") return "⊘";
  return "○";
}

export function crawlStatusText(status: CrawlPageStatus): string {
  return copy.crawlResult.status[status];
}
