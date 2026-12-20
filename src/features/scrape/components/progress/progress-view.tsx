import { copy } from "~/config/copy";
import type { ScrapeStatusSnapshot } from "~/features/scrape/types/detail";
import { buildStageViews, elapsedLabel, progressPercent } from "~/features/scrape/types/progress";
import { StageList } from "./stage-list";

function crawlCounters(current: ScrapeStatusSnapshot): Array<{ label: string; value: number }> {
  const metadata = current.metadata;
  const pages = current.pages;
  const hasPages = pages.length > 0;
  const discovered = hasPages ? pages.length : metadata.discoveredPages;
  const visited = hasPages
    ? pages.filter((page) => page.status !== "queued").length
    : metadata.visitedPages;
  const pending = hasPages
    ? pages.filter((page) => page.status === "queued").length
    : metadata.discoveredPages !== undefined && metadata.visitedPages !== undefined
      ? Math.max(0, metadata.discoveredPages - metadata.visitedPages)
      : undefined;
  const completed = hasPages
    ? pages.filter((page) => page.status === "completed").length
    : metadata.completedPages;
  const skipped = hasPages
    ? pages.filter((page) => page.status === "skipped").length
    : metadata.skippedPages;
  const failed = hasPages
    ? pages.filter((page) => page.status === "failed").length
    : metadata.failedResources;
  return [
    { label: copy.crawlProgress.discovered, value: discovered },
    { label: copy.crawlProgress.visited, value: visited },
    { label: copy.crawlProgress.pending, value: pending },
    { label: copy.crawlProgress.completed, value: completed },
    { label: copy.crawlProgress.skipped, value: skipped },
    { label: copy.crawlProgress.failed, value: failed },
  ].flatMap((entry) =>
    typeof entry.value === "number" ? [{ label: entry.label, value: entry.value }] : [],
  );
}

/**
 * Progress for one job: real stage, real counters from persisted metadata, and
 * an elapsed time derived from the persisted stage timestamp and a ticking
 * clock - never a fabricated phase sequence. Polling is owned by the detail
 * view, so this component never starts a second request loop.
 */
export function ProgressView({ current, now }: { current: ScrapeStatusSnapshot; now: number }) {
  const metadata = current.metadata;
  const stages = buildStageViews(current.status, current.mode, metadata.failedAtStage ?? null);
  const terminal = current.status === "completed" || current.status === "failed";
  const elapsed = elapsedLabel(metadata.stageStartedAt, now, terminal ? current.updatedAt : null);
  const percent = progressPercent(current.status, current.mode);
  const imageCounters =
    current.mode === "images"
      ? [
          { label: copy.imagesProgress.discovered, value: metadata.discoveredImages },
          { label: copy.imagesProgress.processed, value: metadata.processedImages },
          { label: copy.imagesProgress.stored, value: metadata.savedImages },
          { label: copy.imagesProgress.failed, value: metadata.failedResources },
          { label: copy.imagesProgress.pending, value: metadata.pendingImages },
        ].filter((entry) => entry.value !== undefined)
      : [];
  const counters = current.mode === "crawl" ? crawlCounters(current) : imageCounters;
  const counterLabel =
    current.mode === "crawl" ? copy.crawlProgress.label : copy.imagesProgress.label;
  return (
    <section className="progress" aria-label="Extraction progress">
      <div className="progress__head">
        <p className="progress__status">
          {stages.find((stage) => stage.state === "active")?.label ??
            stages[stages.length - 1]?.label}
        </p>
        <p className="progress__meta">
          {percent}%{elapsed ? ` · ${elapsed} elapsed` : ""}
        </p>
      </div>
      {current.status === "failed" ? null : (
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="progress__track"
        >
          <span className="progress__fill" style={{ width: `${percent}%` }} />
        </div>
      )}
      <StageList stages={stages} />
      {counters.length > 0 ? (
        <dl
          className={
            current.mode === "crawl"
              ? "progress__counters progress__counters--crawl"
              : "progress__counters"
          }
          aria-label={counterLabel}
        >
          {counters.map((entry) => (
            <div key={entry.label} className="progress__counter">
              <dt>{entry.label}</dt>
              <dd>{entry.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}
