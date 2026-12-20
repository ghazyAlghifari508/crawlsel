import { ArrowLeftIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { copy } from "~/config/copy";
import { useNow } from "~/features/scrape/hooks/use-now";
import { useScrapeStatus } from "~/features/scrape/hooks/use-scrape-status";
import { retryScrape } from "~/features/scrape/services/http/client";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import { isTerminalScrapeStatus } from "~/features/scrape/types/status";
import { ErrorCard } from "../progress/error-card";
import { ProgressView } from "../progress/progress-view";
import { ResultBoundary } from "./result-boundary";

/**
 * Shared orchestration for one extraction: metadata, real progress while
 * active, typed error with retry when failed, and the result boundary when
 * completed. Polling stops as soon as the status is terminal.
 */
export function DetailView({ initial }: { initial: ScrapeDetail }) {
  const { snapshot, refresh } = useScrapeStatus(initial.id, { initial });
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const current = snapshot ?? initial;
  const terminal = isTerminalScrapeStatus(current.status);
  const now = useNow(!terminal);
  const downloadHref = (artifactId: string) =>
    `/api/scrape/${encodeURIComponent(initial.id)}/artifact/${encodeURIComponent(artifactId)}`;

  async function retry() {
    setRetrying(true);
    setRetryError(null);
    try {
      await retryScrape(initial.id);
      await refresh();
    } catch (cause) {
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
        <p className="eyebrow">{initial.mode} extraction</p>
        <h1 className="detail__title">{initial.title ?? initial.domain}</h1>
        <p className="detail__url">{initial.sourceUrl}</p>
        <p className="detail__meta">
          {initial.status} · started {new Date(initial.createdAt).toLocaleString()}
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
      <ResultBoundary detail={current} downloadHref={downloadHref} onRefresh={refresh} />
    </section>
  );
}
