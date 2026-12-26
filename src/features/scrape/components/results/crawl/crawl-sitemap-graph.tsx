import { ArrowCounterClockwiseIcon, MinusIcon, PlusIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { copy } from "~/config/copy";
import { useCanvasZoom } from "~/features/scrape/hooks/use-canvas-zoom";
import type { CrawlPageSummary } from "~/features/scrape/types/crawl";
import { layoutCrawlGraph } from "~/features/scrape/utils/crawl/graph";
import { CrawlSitemapEdges } from "./crawl-sitemap-graph-edges";
import { CrawlSitemapNodes } from "./crawl-sitemap-graph-nodes";
import { CrawlSitemapSelection } from "./crawl-sitemap-selection";

const CANVAS_FIT_PADDING = 24;
const DRAG_THRESHOLD_PX = 2;

/**
 * Visual sitemap built only from persisted crawl rows: primary discovery edges
 * determine layout, observed links are revealed for the selected page on demand.
 */
export function CrawlSitemapGraph({
  pages,
  selectedId,
  onSelect,
  onViewDetails,
}: {
  pages: ReadonlyArray<CrawlPageSummary>;
  selectedId: string;
  onSelect: (id: string) => void;
  onViewDetails?: () => void;
}) {
  const [revealedFor, setRevealedFor] = useState<string | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const layout = useMemo(() => layoutCrawlGraph(pages, { rankdir: "TB" }), [pages]);
  const {
    zoom,
    pan,
    setZoom,
    setPan,
    zoomIn,
    zoomOut,
    startPan,
    updatePan,
    endPan,
    nudgePan,
    onWheel,
    minZoom,
    maxZoom,
  } = useCanvasZoom({ containerRef: canvasRef });
  const userAdjustedRef = useRef(false);
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null);
  const focusPointRef = useRef<{ x: number; y: number } | null>(null);

  const byId = useMemo(() => {
    const map = new Map<string, CrawlPageSummary>();
    for (const row of pages) map.set(row.id, row);
    return map;
  }, [pages]);
  const pageIdByUrl = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of pages) map.set(row.url, row.id);
    return map;
  }, [pages]);
  const selectedPage = byId.get(selectedId) ?? null;
  const selectedUrl = selectedPage?.url ?? "";
  const selectedRelations = selectedUrl ? layout.relations.byUrl.get(selectedUrl) : undefined;
  const showAdditional = Boolean(selectedUrl) && revealedFor === selectedUrl;

  useEffect(() => {
    const node = layout.nodes.find((item) => item.url === selectedUrl);
    focusPointRef.current = node ? { x: node.x + node.w / 2, y: node.y + node.h / 2 } : null;
  }, [layout.nodes, selectedUrl]);

  const fitToView = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !layout.width || !layout.height) return;
    const rect = canvas.getBoundingClientRect();
    const availableWidth = rect.width - CANVAS_FIT_PADDING * 2;
    const availableHeight = rect.height - CANVAS_FIT_PADDING * 2;
    if (availableWidth <= 0 || availableHeight <= 0) return;
    const fitZoom = Math.min(availableWidth / layout.width, availableHeight / layout.height, 1);
    const clamped = Math.max(minZoom, Math.min(maxZoom, fitZoom));
    setZoom(clamped);
    const contentWidth = layout.width * clamped;
    const contentHeight = layout.height * clamped;
    const focus = focusPointRef.current;
    const x =
      contentWidth <= availableWidth
        ? (rect.width - contentWidth) / 2
        : focus
          ? rect.width / 2 - focus.x * clamped
          : CANVAS_FIT_PADDING;
    const y =
      contentHeight <= availableHeight ? (rect.height - contentHeight) / 2 : CANVAS_FIT_PADDING;
    setPan({ x, y });
  }, [layout.width, layout.height, minZoom, maxZoom, setZoom, setPan]);

  useEffect(() => {
    if (!layout.width || !layout.height || userAdjustedRef.current) return;
    fitToView();
  }, [layout.width, layout.height, fitToView]);

  // Sidebar expansion/collapse changes the canvas width without changing the
  // crawl graph; refit only while the reader has not taken manual control.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (!userAdjustedRef.current) fitToView();
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [fitToView]);

  const handlePointerDown = useCallback(
    (event: React.PointerEvent) => {
      dragOriginRef.current = { x: event.clientX, y: event.clientY };
      startPan(event);
    },
    [startPan],
  );
  const handlePointerMove = useCallback(
    (event: React.PointerEvent) => {
      const origin = dragOriginRef.current;
      if (
        origin &&
        (Math.abs(event.clientX - origin.x) > DRAG_THRESHOLD_PX ||
          Math.abs(event.clientY - origin.y) > DRAG_THRESHOLD_PX)
      ) {
        userAdjustedRef.current = true;
      }
      updatePan(event);
    },
    [updatePan],
  );
  const handlePointerEnd = useCallback(() => {
    dragOriginRef.current = null;
    endPan();
  }, [endPan]);
  const handleZoomIn = useCallback(() => {
    userAdjustedRef.current = true;
    zoomIn();
  }, [zoomIn]);
  const handleZoomOut = useCallback(() => {
    userAdjustedRef.current = true;
    zoomOut();
  }, [zoomOut]);
  const handleWheel = useCallback(
    (event: React.WheelEvent<HTMLDivElement>) => {
      userAdjustedRef.current = true;
      onWheel(event);
    },
    [onWheel],
  );
  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
        event.preventDefault();
        userAdjustedRef.current = true;
        nudgePan(event.key, 40);
      }
      if (event.key.toLowerCase() === "f") {
        event.preventDefault();
        fitToView();
      }
    },
    [nudgePan, fitToView],
  );

  const displayEdges = useMemo(() => {
    if (!showAdditional || !selectedUrl) return layout.primaryEdges;
    const extra = layout.secondaryEdges.filter(
      (edge) => edge.from === selectedUrl || edge.to === selectedUrl,
    );
    return [...layout.primaryEdges, ...extra];
  }, [layout.primaryEdges, layout.secondaryEdges, showAdditional, selectedUrl]);

  if (pages.length === 0) return null;
  const atMinZoom = zoom <= minZoom + 0.005;
  const atMaxZoom = zoom >= maxZoom - 0.005;

  return (
    <div className="crawl-sitemap">
      <div
        className="crawl-sitemap__viewport"
        role="application"
        aria-label={copy.crawlResult.sitemap.canvasLabel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerLeave={handlePointerEnd}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
      >
        <div className="crawl-sitemap__topbar" onPointerDown={(event) => event.stopPropagation()}>
          <div className="crawl-sitemap__zoom-controls">
            <button
              type="button"
              className="crawl-sitemap__icon-button"
              onClick={handleZoomOut}
              disabled={atMinZoom}
              aria-label={copy.crawlResult.sitemap.zoomOut}
            >
              <MinusIcon size={16} weight="bold" aria-hidden="true" />
            </button>
            <span className="crawl-sitemap__zoom-value" aria-live="polite">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              className="crawl-sitemap__icon-button"
              onClick={handleZoomIn}
              disabled={atMaxZoom}
              aria-label={copy.crawlResult.sitemap.zoomIn}
            >
              <PlusIcon size={16} weight="bold" aria-hidden="true" />
            </button>
            <span className="crawl-sitemap__divider" aria-hidden="true" />
            <button
              type="button"
              className="crawl-sitemap__icon-button"
              onClick={fitToView}
              aria-label={copy.crawlResult.sitemap.fit}
              title={copy.crawlResult.sitemap.fit}
            >
              <ArrowCounterClockwiseIcon size={15} weight="bold" aria-hidden="true" />
            </button>
          </div>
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
              onSelect={onSelect}
            />
          </div>
        </div>
      </div>
      <CrawlSitemapSelection
        page={selectedPage}
        relations={selectedRelations ?? null}
        pageIdByUrl={pageIdByUrl}
        showAdditional={showAdditional}
        onToggleAdditional={() => setRevealedFor(showAdditional ? null : selectedUrl)}
        onSelect={onSelect}
        onViewDetails={onViewDetails}
      />
      <div className="crawl-sitemap__footer">
        <p>{copy.crawlResult.sitemap.primaryNote}</p>
        <p>{copy.crawlResult.sitemap.legend}</p>
      </div>
    </div>
  );
}
