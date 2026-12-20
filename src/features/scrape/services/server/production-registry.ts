import { designExtractionHandler } from "~/features/scrape/services/design/handler";
import { htmlExtractionHandler } from "~/features/scrape/services/html/handler";
import { createHandlerRegistry } from "~/features/scrape/services/jobs/handlers";

/**
 * The production handler registry. Generate DESIGN.md and Scrape HTML are
 * enabled through Phase 05; crawl and images stay unavailable until their own
 * phases register real handlers, so submission rejects them with
 * UNSUPPORTED_MODE.
 */
export function createProductionHandlerRegistry() {
  return createHandlerRegistry({
    design: designExtractionHandler,
    html: htmlExtractionHandler,
  });
}
