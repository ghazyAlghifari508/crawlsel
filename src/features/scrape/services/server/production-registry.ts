import { crawlExtractionHandler } from "~/features/scrape/services/crawl/handler";
import { designExtractionHandler } from "~/features/scrape/services/design/handler";
import { htmlExtractionHandler } from "~/features/scrape/services/html/handler";
import { imagesExtractionHandler } from "~/features/scrape/services/images/handler";
import { createHandlerRegistry } from "~/features/scrape/services/jobs/handlers";

/**
 * The production handler registry. All four extraction modes are registered
 * with real handlers: Crawl Website, Generate DESIGN.md, Scrape HTML and
 * Scrape Images.
 */
export function createProductionHandlerRegistry() {
  return createHandlerRegistry({
    crawl: crawlExtractionHandler,
    design: designExtractionHandler,
    html: htmlExtractionHandler,
    images: imagesExtractionHandler,
  });
}
