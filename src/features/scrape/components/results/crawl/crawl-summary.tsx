import { copy } from "~/config/copy";

export interface CrawlCounts {
  discovered: number;
  completed: number;
  failed: number;
  skipped: number;
  queued: number;
}

/** Compact crawl summary: real persisted counters in one restrained line. */
export function CrawlSummary({
  counts,
  maxPages,
  hasRemainingPages,
  status,
}: {
  counts: CrawlCounts;
  maxPages: number | null;
  hasRemainingPages: boolean;
  status: "failed" | "other";
}) {
  const labels = copy.crawlResult;
  const metrics = [
    { key: "discovered", value: counts.discovered, label: labels.discovered },
    { key: "crawled", value: counts.completed, label: labels.crawled },
    ...(counts.failed > 0 ? [{ key: "failed", value: counts.failed, label: labels.failed }] : []),
    ...(counts.skipped > 0
      ? [{ key: "skipped", value: counts.skipped, label: labels.skipped }]
      : []),
    ...(counts.queued > 0 ? [{ key: "pending", value: counts.queued, label: labels.pending }] : []),
  ];
  const partial = counts.failed > 0 || counts.skipped > 0;
  const notice =
    status === "failed"
      ? counts.completed > 0
        ? labels.partialNotice(counts.failed, counts.skipped)
        : labels.allFailedNotice
      : partial
        ? labels.partialNotice(counts.failed, counts.skipped)
        : null;
  const reachedPageLimit =
    maxPages !== null && counts.discovered >= maxPages && (counts.queued > 0 || hasRemainingPages);
  const limitNote = reachedPageLimit
    ? labels.limitReachedNotice(maxPages)
    : counts.queued > 0
      ? labels.incompleteQueueNotice
      : null;

  return (
    <div className="crawl-summary">
      <dl className="crawl-summary__metrics" aria-label={labels.summaryLabel}>
        {metrics.map((metric) => (
          <div key={metric.key} className="crawl-summary__metric">
            <dd>{metric.value}</dd>
            <dt>{metric.label}</dt>
          </div>
        ))}
      </dl>
      {limitNote ? (
        <p className="crawl-summary__note" role="status">
          {limitNote}
        </p>
      ) : null}
      {notice ? (
        <p
          className={status === "failed" ? "crawl-summary__notice" : "crawl-summary__note"}
          role="status"
        >
          {notice}
        </p>
      ) : null}
    </div>
  );
}
