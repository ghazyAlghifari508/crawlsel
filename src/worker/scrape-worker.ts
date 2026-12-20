import { closeDb } from "~/db/index.server";
import { loadWorkerRuntime, startWorker } from "./runtime";
import { installShutdownHandlers } from "./shutdown";

/**
 * Standalone Node extraction worker.
 *
 * Run with `bun run dev:worker` (tsx) or `bun run worker`. Credentials are
 * validated by the typed env schema before anything starts. SIGINT and SIGTERM
 * stop claiming new jobs, abort in-flight work, let the pool drain, and close
 * the browser provider and database pool.
 */
async function main(): Promise<void> {
  const { dependencies, config } = loadWorkerRuntime();
  const controller = new AbortController();
  const logger = dependencies.logger;
  logger.info("extraction worker starting", {
    concurrency: config.concurrency,
    browserMode: config.browserMode,
    artifactStore: config.artifactStoreKind,
  });
  const disposeSignals = installShutdownHandlers({ controller, logger });

  const loop = startWorker(dependencies, {
    signal: controller.signal,
    concurrency: config.concurrency,
    jobTimeoutMs: config.jobTimeoutMs,
  });

  try {
    const stats = await loop.done;
    logger.info("extraction worker stopped", { ...stats });
  } finally {
    disposeSignals();
    await dependencies.provider.close().catch((error: unknown) => {
      logger.error("browser provider close failed", { error });
    });
    await closeDb().catch((error: unknown) => {
      logger.error("database pool close failed", { error });
    });
  }
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    process.stderr.write(
      `${JSON.stringify({
        level: "error",
        message: "extraction worker crashed",
        error: error instanceof Error ? error.message : String(error),
      })}\n`,
    );
    process.exitCode = 1;
  });
}
