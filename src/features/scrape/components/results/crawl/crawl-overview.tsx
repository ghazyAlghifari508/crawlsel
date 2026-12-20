import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { copy } from "~/config/copy";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";

export interface CrawlOverviewCounts {
  discovered: number;
  completed: number;
  skipped: number;
  failed: number;
  pending: number;
}

/** Actual crawl counters, source identity, limits and honest partial-result notes. */
export function CrawlOverview({
  detail,
  counts,
  downloading,
  onDownload,
}: {
  detail: ScrapeDetail;
  counts: CrawlOverviewCounts;
  downloading: boolean;
  onDownload: () => void;
}) {
  const stats = [
    { key: "discovered", label: copy.crawlResult.discovered, value: counts.discovered },
    { key: "completed", label: copy.crawlResult.completed, value: counts.completed },
    ...(counts.skipped > 0
      ? [{ key: "skipped", label: copy.crawlResult.skipped, value: counts.skipped }]
      : []),
    { key: "failed", label: copy.crawlResult.failed, value: counts.failed },
    ...(counts.pending > 0
      ? [{ key: "pending", label: copy.crawlResult.pending, value: counts.pending }]
      : []),
  ];
  const partial = counts.failed > 0 || counts.skipped > 0;
  return (
    <header className="crawl-overview">
      <div className="crawl-overview__head">
        <div className="crawl-overview__identity">
          <p className="eyebrow">Crawl Website</p>
          <h2 id="result-title" className="crawl-overview__title">
            {copy.crawlResult.title}
          </h2>
          <a
            href={detail.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="crawl-overview__source"
          >
            {detail.sourceUrl}
          </a>
        </div>
        <button
          type="button"
          className="button-primary crawl-overview__download"
          onClick={onDownload}
          disabled={downloading}
        >
          <DownloadSimpleIcon size={16} weight="bold" aria-hidden="true" />
          {downloading ? copy.crawlResult.downloading : copy.crawlResult.download}
        </button>
      </div>
      <div className="crawl-overview__card">
        <dl className="crawl-stats" aria-label={copy.crawlResult.summaryLabel}>
          {stats.map((stat) => (
            <div key={stat.key} className="crawl-stats__item">
              <dt>{stat.label}</dt>
              <dd>{stat.value}</dd>
            </div>
          ))}
        </dl>
        {detail.crawlScope ? (
          <p className="crawl-overview__note">
            {copy.crawlResult.scopeLimit(detail.crawlScope.maxPages)}
          </p>
        ) : null}
      </div>
      {detail.status === "failed" ? (
        <p className="notice notice--error" role="status">
          {counts.completed > 0
            ? copy.crawlResult.partialNotice(counts.failed, counts.skipped)
            : copy.crawlResult.allFailedNotice}
        </p>
      ) : partial ? (
        <p className="notice" role="status">
          {copy.crawlResult.partialNotice(counts.failed, counts.skipped)}
        </p>
      ) : null}
      <p className="crawl-overview__limitations">{copy.crawlResult.limitations}</p>
    </header>
  );
}
