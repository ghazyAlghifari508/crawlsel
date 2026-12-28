import { useEffect, useRef, useState } from "react";
import { useNow } from "~/features/scrape/hooks/use-now";
import { useScrapeStatus } from "~/features/scrape/hooks/use-scrape-status";
import { retryScrape, ScrapeApiError } from "~/features/scrape/services/http/client";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import { isTerminalScrapeStatus } from "~/features/scrape/types/status";
import { ErrorCard } from "../progress/error-card";
import { ProgressView } from "../progress/progress-view";
import { SignInNotice } from "../shared/sign-in-notice";
import { ExtractionNotFound } from "./extraction-not-found";
import { ResultBoundary } from "./result-boundary";
import { ResultHeader } from "./result-header";

/**
 * Shared orchestration for one extraction: metadata, real progress while
 * active, typed error with retry when failed, and the result boundary when
 * completed. Polling stops as soon as the status is terminal or auth expires.
 */
export function DetailView({
  initial,
  onUnauthenticated,
  onStatusTransition,
}: {
  initial: ScrapeDetail;
  onUnauthenticated?: () => Promise<void> | void;
  onStatusTransition?: () => Promise<void> | void;
}) {
  const { snapshot, unauthenticated, notFound, refresh } = useScrapeStatus(initial.id, { initial });
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [retryUnauthenticated, setRetryUnauthenticated] = useState(false);
  const current = snapshot ?? initial;
  const terminal = isTerminalScrapeStatus(current.status);
  const retryCooldownActive =
    current.status === "failed" && Boolean(current.metadata.retryAfterExpiresAt);
  const now = useNow(retryCooldownActive);
  const prevTerminal = useRef(isTerminalScrapeStatus(initial.status));
  const onTransitionRef = useRef(onStatusTransition);
  onTransitionRef.current = onStatusTransition;

  useEffect(() => {
    if (unauthenticated || retryUnauthenticated) {
      void onUnauthenticated?.();
    }
  }, [onUnauthenticated, retryUnauthenticated, unauthenticated]);

  useEffect(() => {
    if (terminal !== prevTerminal.current) {
      prevTerminal.current = terminal;
      void onTransitionRef.current?.();
    }
  }, [terminal]);

  if (unauthenticated || retryUnauthenticated) {
    return (
      <section className="detail">
        <SignInNotice nextPath={`/scrape/${encodeURIComponent(initial.id)}`} />
      </section>
    );
  }

  if (notFound) {
    return (
      <section className="detail">
        <ExtractionNotFound />
      </section>
    );
  }

  async function retry() {
    setRetrying(true);
    setRetryError(null);
    try {
      await retryScrape(initial.id);
      await refresh();
      await onStatusTransition?.();
    } catch (cause) {
      if (cause instanceof ScrapeApiError && cause.code === "UNAUTHENTICATED") {
        setRetryUnauthenticated(true);
        return;
      }
      setRetryError(cause instanceof Error ? cause.message : "The retry was not accepted.");
    } finally {
      setRetrying(false);
    }
  }

  const wide = current.mode === "design" || current.mode === "crawl";
  const classes = [
    "detail",
    wide ? "detail--wide" : "",
    current.mode === "design" ? "detail--design" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section className={classes}>
      <div className="detail__top">
        <ResultHeader detail={current} />
        {terminal ? null : <ProgressView current={current} />}
        {current.status === "failed" ? (
          <ErrorCard detail={current} now={now} retrying={retrying} onRetry={() => void retry()} />
        ) : null}
        {retryError ? (
          <p className="notice notice--error" role="alert">
            {retryError}
          </p>
        ) : null}
      </div>
      <ResultBoundary detail={current} onRefresh={refresh} />
    </section>
  );
}
