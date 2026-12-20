import { htmlExtractionHandler } from "~/features/scrape/services/html/handler";
import { createHandlerRegistry } from "~/features/scrape/services/jobs/handlers";

/**
 * The production handler registry. Scrape HTML is enabled through Phase 04;
 * the other modes stay unavailable until their own phases register real
 * handlers, so submission rejects them with UNSUPPORTED_MODE.
 */
export function createProductionHandlerRegistry() {
  return createHandlerRegistry({ html: htmlExtractionHandler });
}
