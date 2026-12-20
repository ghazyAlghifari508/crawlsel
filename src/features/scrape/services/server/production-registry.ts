import { designExtractionHandler } from "~/features/scrape/services/design/handler";
import { htmlExtractionHandler } from "~/features/scrape/services/html/handler";
import { imagesExtractionHandler } from "~/features/scrape/services/images/handler";
import { createHandlerRegistry } from "~/features/scrape/services/jobs/handlers";

/**
 * The production handler registry. Generate DESIGN.md, Scrape HTML and Scrape
 * Images are enabled through Phase 06; Crawl Website stays unavailable until
 * its own phase registers a real handler, so submission rejects it with
 * UNSUPPORTED_MODE.
 */
export function createProductionHandlerRegistry() {
  return createHandlerRegistry({
    design: designExtractionHandler,
    html: htmlExtractionHandler,
    images: imagesExtractionHandler,
  });
}
