import {
  ArrowsInSimpleIcon,
  ArrowsOutSimpleIcon,
  FrameCornersIcon,
  MinusIcon,
  PlusIcon,
} from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { Tooltip, TooltipGroup } from "~/components/ui/knowns/tooltip";
import { copy } from "~/config/copy";
import type { CrawlPageSummary } from "~/features/scrape/types/crawl";
import { layoutCrawlGraph } from "~/features/scrape/utils/crawl/graph";
import { CrawlSitemapEdges } from "./crawl-sitemap-edges";
import { CrawlSitemapNodes } from "./crawl-sitemap-nodes";
import { useCrawlSitemapViewport } from "./use-crawl-sitemap-viewport";

/**
 * Sitemap canvas built only from persisted crawl rows. Discovery edges decide
 * the layout; links observed in page HTML stay hidden until the reader reveals
 * the selected page's observed links. Newly opened sitemaps initialize at 100%
 * zoom centered on the crawl root; Fit View remains an explicit user action.
 */
export function CrawlSitemapGraph({
  scrapeId,
  pages,
  selectedId,
  onSelect,
  onOpenDetails,
}: {
  scrapeId?: string;
  pages: ReadonlyArray<CrawlPageSummary>;
  selectedId: string;
  onSelect: (id: string) => void;
  onOpenDetails?: (id: string) => void;
}) {
  const [revealedFor, setRevealedFor] = useState<string | null>(null);
  const [revealedSelection, setRevealedSelection] = useState("");
  const [expanded, setExpanded] = useState(false);
  const layout = useMemo(() => layoutCrawlGraph(pages), [pages]);
  const rootNode = useMemo(() => layout.nodes.find((node) => node.isRoot) ?? null, [layout.nodes]);
  const fallbackFocus = layout.nodes[0] ?? null;
  const {
    canvasRef,
    zoom,
    pan,
    minZoom,
    maxZoom,
    handleZoomIn,
    handleZoomOut,
    handleFit,
    handlePointerDown,
    handlePointerMove,
    handlePointerEnd,
    handleKeyDown,
    consumeNodeClickSuppression,
  } = useCrawlSitemapViewport({
    scrapeId,
    width: layout.width,
    height: layout.height,
    rootNode,
    fallbackFocus,
  });

  const byId = useMemo(() => {
    const map = new Map<string, CrawlPageSummary>();
    for (const row of pages) map.set(row.id, row);
    return map;
  }, [pages]);
  const selectedPage = byId.get(selectedId) ?? null;
  const selectedUrl = selectedPage?.url ?? "";
  const selectedRelations = selectedUrl ? layout.relations.byUrl.get(selectedUrl) : undefined;

  // Revealing observed links belongs to one selected page; selecting another
  // page starts from the clean discovery-only view.
  if (selectedId !== revealedSelection) {
    setRevealedSelection(selectedId);
    setRevealedFor(null);
  }
  const showObserved = Boolean(selectedUrl) && revealedFor === selectedUrl;

  const displayEdges = useMemo(() => {
    if (!showObserved || !selectedUrl) return layout.primaryEdges;
    const observed = layout.secondaryEdges.filter(
      (edge) => edge.from === selectedUrl || edge.to === selectedUrl,
    );
    return [...layout.primaryEdges, ...observed];
  }, [layout.primaryEdges, layout.secondaryEdges, showObserved, selectedUrl]);

  if (pages.length === 0) return null;
  const atMinZoom = zoom <= minZoom + 0.005;
  const atMaxZoom = zoom >= maxZoom - 0.005;
  const labels = copy.crawlResult.sitemap;

  return (
    <div
      className={expanded ? "crawl-sitemap crawl-sitemap--expanded" : "crawl-sitemap"}
      data-expanded={expanded}
    >
      <div
        className="crawl-sitemap__viewport"
        role="application"
        aria-label={labels.canvasLabel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerLeave={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onKeyDown={handleKeyDown}
      >
        <div className="crawl-sitemap__controls" onPointerDown={(event) => event.stopPropagation()}>
          <TooltipGroup delay={250}>
            <div className="crawl-sitemap__zoom-controls">
              <Tooltip content={labels.zoomOut} side="bottom">
                <button
                  type="button"
                  className="crawl-sitemap__icon-button"
                  onClick={handleZoomOut}
                  disabled={atMinZoom}
                  aria-label={labels.zoomOut}
                >
                  <MinusIcon size={16} weight="bold" aria-hidden="true" />
                </button>
              </Tooltip>
              <span className="crawl-sitemap__zoom-value" aria-live="polite">
                {Math.round(zoom * 100)}%
              </span>
              <Tooltip content={labels.zoomIn} side="bottom">
                <button
                  type="button"
                  className="crawl-sitemap__icon-button"
                  onClick={handleZoomIn}
                  disabled={atMaxZoom}
                  aria-label={labels.zoomIn}
                >
                  <PlusIcon size={16} weight="bold" aria-hidden="true" />
                </button>
              </Tooltip>
              <span className="crawl-sitemap__divider" aria-hidden="true" />
              <Tooltip content={labels.fitHint} side="bottom">
                <button
                  type="button"
                  className="crawl-sitemap__icon-button"
                  onClick={handleFit}
                  aria-label={labels.fit}
                >
                  <FrameCornersIcon size={15} weight="bold" aria-hidden="true" />
                </button>
              </Tooltip>
              <Tooltip content={expanded ? labels.exitFullscreen : labels.fullscreen} side="bottom">
                <button
                  type="button"
                  className="crawl-sitemap__icon-button"
                  onClick={() => setExpanded((current) => !current)}
                  aria-label={expanded ? labels.exitFullscreen : labels.fullscreen}
                  aria-pressed={expanded}
                >
                  {expanded ? (
                    <ArrowsInSimpleIcon size={15} weight="bold" aria-hidden="true" />
                  ) : (
                    <ArrowsOutSimpleIcon size={15} weight="bold" aria-hidden="true" />
                  )}
                </button>
              </Tooltip>
            </div>
          </TooltipGroup>
        </div>
        <div ref={canvasRef} className="crawl-sitemap__canvas">
          <div
            className="crawl-sitemap__world"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              width: layout.width,
              height: layout.height,
            }}
          >
            <CrawlSitemapEdges
              width={layout.width}
              height={layout.height}
              edges={displayEdges}
              selectedUrl={selectedUrl}
            />
            <CrawlSitemapNodes
              pages={pages}
              nodes={layout.nodes}
              selectedId={selectedId}
              onSelect={(id) => {
                if (consumeNodeClickSuppression()) return;
                onSelect(id);
                onOpenDetails?.(id);
              }}
            />
          </div>
        </div>
        <div className="crawl-sitemap__legend" onPointerDown={(event) => event.stopPropagation()}>
          <span className="crawl-sitemap__legend-item">
            <svg width="16" height="6" viewBox="0 0 16 6" aria-hidden="true">
              <line
                x1="0"
                y1="3"
                x2="16"
                y2="3"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
            <span>{labels.discoveryLegend}</span>
          </span>
          {selectedPage && selectedRelations && selectedRelations.additionalCount > 0 ? (
            <button
              type="button"
              className="crawl-sitemap__legend-toggle"
              data-active={showObserved ? "true" : undefined}
              onClick={() => setRevealedFor(showObserved ? null : selectedUrl)}
              aria-expanded={showObserved}
              title={showObserved ? labels.hidePageLinks : labels.showPageLinks}
            >
              <svg width="16" height="6" viewBox="0 0 16 6" aria-hidden="true">
                <line
                  x1="0"
                  y1="3"
                  x2="16"
                  y2="3"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeDasharray="4 3"
                  strokeLinecap="round"
                />
              </svg>
              <span>{labels.otherLinks(selectedRelations.additionalCount)}</span>
            </button>
          ) : (
            <span className="crawl-sitemap__legend-item">
              <svg width="16" height="6" viewBox="0 0 16 6" aria-hidden="true">
                <line
                  x1="0"
                  y1="3"
                  x2="16"
                  y2="3"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeDasharray="4 3"
                  strokeLinecap="round"
                />
              </svg>
              <span>{labels.pageLinksLegend}</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
