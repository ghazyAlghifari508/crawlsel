import { createHandlerRegistry } from "~/features/scrape/services/jobs/handlers";

/**
 * The production handler registry. Mode handlers are registered by their own
 * phases (HTML, DESIGN.md, images, crawl); until one exists a mode is reported
 * as unavailable and its submission is rejected with UNSUPPORTED_MODE.
 */
export function createProductionHandlerRegistry() {
  return createHandlerRegistry({});
}
