import { fetchCrawlPage, fetchCrawlPages } from "~/features/scrape/services/http/client";
import {
  type CrawlPageDetail,
  parseCrawlPageResponse,
  parseCrawlPagesResponse,
} from "~/features/scrape/types/crawl";

/** Loads one owner-scoped page on demand and validates the wire payload. */
export async function loadCrawlPageDetail(
  scrapeId: string,
  pageId: string,
): Promise<CrawlPageDetail> {
  const page = parseCrawlPageResponse(await fetchCrawlPage(scrapeId, pageId));
  if (!page) throw new Error("The server returned an unexpected crawl page payload.");
  return page;
}

/** Loads every persisted page with full content for explicit blueprint export. */
export async function loadCrawlExportPages(scrapeId: string): Promise<CrawlPageDetail[]> {
  const pages = parseCrawlPagesResponse(await fetchCrawlPages(scrapeId));
  if (!pages) throw new Error("The server returned an unexpected crawl pages payload.");
  return pages;
}
