import { ArrowLeftIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { copy } from "~/config/copy";
import { useNow } from "~/features/scrape/hooks/use-now";
import { useScrapeStatus } from "~/features/scrape/hooks/use-scrape-status";
import { retryScrape, ScrapeApiError } from "~/features/scrape/services/http/client";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import { resolveHistoryStatusGroup } from "~/features/scrape/types/history";
import { scrapeModeLabel } from "~/features/scrape/types/modes";
import { isTerminalScrapeStatus } from "~/features/scrape/types/status";
import { ErrorCard } from "../progress/error-card";
import { ProgressView } from "../progress/progress-view";
import { SignInNotice } from "../shared/sign-in-notice";
import { ResultBoundary } from "./result-boundary";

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
  const now = useNow(!terminal && !unauthenticated && !retryUnauthenticated && !notFound);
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
        <SignInNotice nextPath={`/scrape/${encodeURIComponent(initial.id)}`} reason="expired" />
      </section>
    );
  }

  if (notFound) {
    return (
      <section className="not-found">
        <p className="eyebrow">404</p>
        <h1 className="type-heading-lg">{copy.detail.notFoundTitle}</h1>
        <p className="type-body">{copy.detail.notFoundBody}</p>
        <div className="route-state__actions">
          <Link to="/scrape/history" className="button-secondary">
            {copy.detail.backToHistory}
          </Link>
          <Link to="/scrape" className="button-primary">
            {copy.detail.backToWorkspace}
          </Link>
        </div>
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

  return (
    <section className="detail">
      <div className="detail__toolbar">
        <Link to="/scrape/history" className="button-ghost">
          <ArrowLeftIcon size={16} weight="bold" aria-hidden="true" />
          {copy.detail.backToHistory}
        </Link>
        <Link to="/scrape" search={{ mode: initial.mode }} className="button-secondary">
          {copy.detail.backToWorkspace}
        </Link>
      </div>
      <header className="detail__head">
        <h1 className="detail__title">{initial.title ?? initial.domain}</h1>
        <p className="detail__url">{initial.sourceUrl}</p>
        <p className="detail__meta">
          <span className={`status-tag status-tag--${resolveHistoryStatusGroup(current.status)}`}>
            {current.status}
          </span>
          <span>{scrapeModeLabel(initial.mode)}</span>
          <span>Started {new Date(initial.createdAt).toLocaleString()}</span>
        </p>
      </header>
      {terminal ? null : <ProgressView current={current} now={now} />}
      {current.status === "failed" ? (
        <ErrorCard detail={current} now={now} retrying={retrying} onRetry={() => void retry()} />
      ) : null}
      {retryError ? (
        <p className="notice notice--error" role="alert">
          {retryError}
        </p>
      ) : null}
      <ResultBoundary detail={current} onRefresh={refresh} />
    </section>
  );
}
