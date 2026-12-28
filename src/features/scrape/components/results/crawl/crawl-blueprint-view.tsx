import { useEffect, useState } from "react";
import { EmptyState, EmptyStateDescription, EmptyStateTitle } from "~/components/ui/empty-state";
import { copy } from "~/config/copy";
import { loadCrawlExportPages } from "~/features/scrape/services/crawl/result-client";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import type { CrawlPageDetail } from "~/features/scrape/types/crawl";
import { buildWebsiteBlueprint } from "~/features/scrape/utils/crawl/blueprint";
import { DocumentSurface } from "../../shared/document-surface";
import { Notice } from "../../shared/notice";

interface BlueprintState {
  markdown: string | null;
  loading: boolean;
  error: string | null;
  attempt: number;
}

/**
 * Blueprint view: the deterministic website blueprint generated from the
 * persisted crawl pages. The complete page payload is fetched once, on demand,
 * and reused by the document surface for rendered view, source, copy and
 * download. Opening the tab never starts another crawl.
 */
export function CrawlBlueprintView({
  detail,
  loadExportPages = loadCrawlExportPages,
  hasCompletedPages,
}: {
  detail: ScrapeDetail;
  loadExportPages?: (scrapeId: string) => Promise<CrawlPageDetail[]>;
  hasCompletedPages: boolean;
}) {
  const labels = copy.crawlResult.blueprint;
  const [state, setState] = useState<BlueprintState>({
    markdown: null,
    loading: false,
    error: null,
    attempt: 0,
  });

  useEffect(() => {
    if (!hasCompletedPages) return;
    let active = true;
    setState((current) => ({ ...current, loading: true, error: null }));
    void loadExportPages(detail.id)
      .then((pages) => {
        if (!active) return;
        const markdown = buildWebsiteBlueprint({
          pages,
          sourceUrl: detail.sourceUrl,
          ...(detail.crawlScope ? { scope: detail.crawlScope } : {}),
          ...(detail.metadata.capturedAt ? { capturedAt: detail.metadata.capturedAt } : {}),
          domain: detail.domain,
        });
        setState((current) => ({ ...current, markdown, loading: false, error: null }));
      })
      .catch(() => {
        if (!active) return;
        setState((current) => ({ ...current, loading: false, error: labels.loadFailed }));
      });
    return () => {
      active = false;
    };
  }, [
    detail.id,
    detail.sourceUrl,
    detail.crawlScope,
    detail.metadata.capturedAt,
    detail.domain,
    hasCompletedPages,
    loadExportPages,
    labels.loadFailed,
  ]);

  if (!hasCompletedPages) {
    return (
      <EmptyState variant="compact">
        <EmptyStateTitle as="h2">{labels.emptyTitle}</EmptyStateTitle>
        <EmptyStateDescription>{labels.emptyBody}</EmptyStateDescription>
      </EmptyState>
    );
  }

  if (state.error) {
    return (
      <div className="crawl-blueprint">
        <Notice tone="error">{state.error}</Notice>
        <button
          type="button"
          className="button-secondary button--small"
          onClick={() => setState((current) => ({ ...current, attempt: current.attempt + 1 }))}
        >
          {labels.retry}
        </button>
      </div>
    );
  }

  if (state.loading || state.markdown === null) {
    return (
      <p className="crawl-blueprint__status" role="status">
        {labels.loading}
      </p>
    );
  }

  return (
    <div className="crawl-blueprint">
      <p className="crawl-blueprint__note">{labels.note}</p>
      <DocumentSurface
        markdown={state.markdown}
        filename="website-blueprint.md"
        toolbarLabel={labels.toolbarLabel}
        renderedLabel={labels.renderedMode}
        sourceLabel={labels.sourceMode}
        copyLabel={labels.copy}
        copiedLabel={labels.copied}
        downloadLabel={labels.download}
        downloadStartedLabel={labels.downloadStarted}
        copyFailedLabel={labels.copyFailed}
        downloadFailedLabel={labels.downloadFailed}
      />
    </div>
  );
}
