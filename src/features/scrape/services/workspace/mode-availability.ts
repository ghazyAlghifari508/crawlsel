import type { ExtractionHandlerRegistry } from "~/features/scrape/services/jobs/handlers";
import { isModeAvailable, type ScrapeModeRegistration } from "~/features/scrape/types/modes";
import type { ScrapeMode } from "~/features/scrape/types/status";
import { ExtractionError } from "~/lib/errors";

/**
 * Single availability source for both the server boundary and the workspace UI.
 * Only a genuinely registered production handler makes a mode available; the
 * registry is the only input, so no mode list can drift from what the worker
 * can actually run.
 */
export function registeredModeRegistrations(
  registry: ExtractionHandlerRegistry,
): ScrapeModeRegistration[] {
  return (["design", "html", "crawl", "images"] as const).map((mode) => ({
    mode,
    available: registry.has(mode),
  }));
}

export function assertModeAvailable(registry: ExtractionHandlerRegistry, mode: ScrapeMode): void {
  if (!isModeAvailable(mode, registeredModeRegistrations(registry))) {
    throw new ExtractionError("UNSUPPORTED_MODE");
  }
}
