import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import { CrawlResultView } from "../results/crawl/crawl-result-view";
import { DesignResultView } from "../results/design/design-result-view";
import { HtmlResultView } from "../results/html/html-result-view";
import { ImagesResultView } from "../results/images/images-result-view";

/**
 * Where mode-specific result views attach. Crawl Website, Generate DESIGN.md,
 * Scrape HTML and Scrape Images are all implemented here; stored partial rows
 * stay visible for failed crawls and image runs so genuine failure evidence and
 * completed results are shown.
 */
export function ResultBoundary({
  detail,
  onRefresh,
  onUnauthenticated,
}: {
  detail: ScrapeDetail;
  onRefresh?: () => Promise<unknown>;
  onUnauthenticated?: () => Promise<void> | void;
}) {
  if (
    detail.mode === "images" &&
    (detail.status === "completed" || (detail.status === "failed" && detail.images.length > 0))
  ) {
    return <ImagesResultView detail={detail} />;
  }
  if (
    detail.mode === "crawl" &&
    (detail.status === "completed" || (detail.status === "failed" && detail.pages.length > 0))
  ) {
    return <CrawlResultView detail={detail} />;
  }
  if (detail.status !== "completed") return null;
  if (detail.mode === "html") {
    return <HtmlResultView detail={detail} {...(onUnauthenticated ? { onUnauthenticated } : {})} />;
  }
  if (detail.mode === "design") {
    return <DesignResultView detail={detail} onRefresh={onRefresh} />;
  }
  return null;
}
