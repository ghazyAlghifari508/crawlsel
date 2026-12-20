import type { Database } from "~/db/index.server";
import type { ScrapeRow } from "~/db/schema";
import type { BrowserLease } from "~/features/scrape/services/capture/provider";
import type { ArtifactStore } from "~/lib/storage/artifact-store";
import type { ScrapeJobClaim } from "./lease";
import type { ScrapeJobUpdater } from "./update";

/** Everything a mode handler may use; nothing it must reach around for. */
interface ExtractionJobContext {
  readonly db: Database;
  readonly scrape: ScrapeRow;
  readonly claim: ScrapeJobClaim;
  readonly signal: AbortSignal;
  readonly updater: ScrapeJobUpdater;
  readonly artifacts: ArtifactStore;
  readonly acquireBrowser: () => Promise<BrowserLease>;
  /** Absolute worker deadline (epoch ms) when available, used for bounded AI work. */
  readonly deadlineAt?: number;
  readonly log: (message: string, context?: Record<string, unknown>) => void;
}

/**
 * A mode handler owns the extraction for exactly one `ScrapeMode` and returns
 * only when the job's persisted outcome is final (completed or failed).
 * Handlers must honour `context.signal`, use `context.updater` for every write,
 * and release any browser/storage resources they acquire before returning.
 */
export type ExtractionHandler = (context: ExtractionJobContext) => Promise<void>;

export type ExtractionHandlerRegistry = ReadonlyMap<string, ExtractionHandler>;

export function createHandlerRegistry(
  handlers: Readonly<Record<string, ExtractionHandler>>,
): ExtractionHandlerRegistry {
  return new Map(Object.entries(handlers));
}
