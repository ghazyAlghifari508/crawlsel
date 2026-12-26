import { ArrowLeftIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import { resolveHistoryStatusGroup } from "~/features/scrape/types/history";
import { scrapeModeLabel } from "~/features/scrape/types/modes";
import { isTerminalScrapeStatus, type ScrapeStatus } from "~/features/scrape/types/status";
import { formatTimestamp } from "~/features/scrape/utils/format-timestamp";

/** Compact shared header above every extraction result view. */
export function ResultHeader({
  detail,
  status,
  updatedAt,
}: {
  detail: ScrapeDetail;
  status: ScrapeStatus;
  updatedAt: string;
}) {
  const terminal = isTerminalScrapeStatus(status);
  return (
    <header className="result-header">
      <div className="result-header__main">
        <div className="result-header__identity">
          <Link to="/scrape/history" className="result-header__back">
            <ArrowLeftIcon size={14} weight="bold" aria-hidden="true" />
            <span>{copy.detail.backToHistory}</span>
          </Link>
          <h1 className="result-header__title">{detail.title ?? detail.domain}</h1>
          <p className="result-header__source">
            <a
              href={detail.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="result-header__domain"
              title={detail.sourceUrl}
            >
              {detail.domain}
            </a>
            <span className="result-header__url" title={detail.sourceUrl}>
              {detail.sourceUrl}
            </span>
          </p>
        </div>
        <Link
          to="/scrape"
          search={{ mode: detail.mode }}
          className="button-secondary button--small result-header__new"
        >
          {copy.detail.backToWorkspace}
        </Link>
      </div>
      <div className="result-header__meta">
        <span className={`status-tag status-tag--${resolveHistoryStatusGroup(status)}`}>
          {status}
        </span>
        <span>{scrapeModeLabel(detail.mode)}</span>
        <span>
          Started <time dateTime={detail.createdAt}>{formatTimestamp(detail.createdAt)}</time>
        </span>
        {terminal ? (
          <span>
            {status === "completed" ? "Completed" : "Updated"}{" "}
            <time dateTime={updatedAt}>{formatTimestamp(updatedAt)}</time>
          </span>
        ) : null}
      </div>
    </header>
  );
}
