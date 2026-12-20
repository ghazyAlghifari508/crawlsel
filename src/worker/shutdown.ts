import type { Logger } from "~/lib/logger";

export interface ShutdownSignals {
  controller: AbortController;
  logger: Logger;
  /** Test seam; defaults to the real process. */
  process?: Pick<NodeJS.Process, "once" | "off">;
}

/**
 * Wires SIGINT/SIGTERM to a single abort. The first signal stops claiming,
 * aborts in-flight jobs, and lets the pool drain; later signals are ignored so
 * shutdown cannot be re-triggered mid-drain.
 */
export function installShutdownHandlers({
  controller,
  logger,
  process: target = process,
}: ShutdownSignals): () => void {
  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info("shutdown requested", { signal });
    controller.abort();
  };
  const onSigint = (): void => shutdown("SIGINT");
  const onSigterm = (): void => shutdown("SIGTERM");
  target.once("SIGINT", onSigint);
  target.once("SIGTERM", onSigterm);
  return () => {
    target.off("SIGINT", onSigint);
    target.off("SIGTERM", onSigterm);
  };
}
