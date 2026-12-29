import {
  ArrowsInSimpleIcon,
  ArrowsOutSimpleIcon,
  ArrowUUpLeftIcon,
  MinusIcon,
  PlusIcon,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Tooltip, TooltipGroup } from "~/components/ui/knowns/tooltip";
import { copy } from "~/config/copy";
import { useCanvasZoom } from "~/features/scrape/hooks/use-canvas-zoom";
import type { CrawlPageSummary } from "~/features/scrape/types/crawl";
import { layoutCrawlGraph } from "~/features/scrape/utils/crawl/graph";
import { fitCrawlViewport, initialCrawlViewport } from "~/features/scrape/utils/crawl/viewport";
import { CrawlSitemapEdges } from "./crawl-sitemap-edges";
import { CrawlSitemapNodes } from "./crawl-sitemap-nodes";

const CANVAS_FIT_PADDING = 32;
const DRAG_THRESHOLD_PX = 2;
/** Fit must be able to show a wide graph whole; the initial view stays readable. */
const CRAWL_MIN_ZOOM = 0.15;
const CRAWL_MAX_ZOOM = 1.8;

interface CanvasSize {
  width: number;
  height: number;
}

/**
 * Sitemap canvas built only from persisted crawl rows. Discovery edges decide
 * the layout; links observed in page HTML stay hidden until the reader reveals
 * the selected page's observed links. The initial viewport is chosen from the
 * measured canvas and graph size, and the reader's zoom and pan are preserved
 * across selection and unrelated updates.
 */
export function CrawlSitemapGraph({
  pages,
  selectedId,
  onSelect,
  onOpenDetails,
}: {
  pages: ReadonlyArray<CrawlPageSummary>;
  selectedId: string;
  onSelect: (id: string) => void;
  onOpenDetails?: (id: string) => void;
}) {
  const [revealedFor, setRevealedFor] = useState<string | null>(null);
  const [revealedSelection, setRevealedSelection] = useState("");
  const [canvas, setCanvas] = useState<CanvasSize>({ width: 0, height: 0 });
  const [expanded, setExpanded] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  const userAdjustedRef = useRef(false);
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null);
  const layout = useMemo(() => layoutCrawlGraph(pages), [pages]);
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
  } = useCanvasZoom({
    containerRef: canvasRef,
    minZoom: CRAWL_MIN_ZOOM,
    maxZoom: CRAWL_MAX_ZOOM,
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

  // Measure the canvas before choosing the initial viewport. A sidebar collapse
  // only changes the measured width, which re-fits while the reader has not
  // taken manual control of zoom or pan.
  useEffect(() => {
    const element = canvasRef.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      setCanvas((current) =>
        Math.abs(current.width - rect.width) < 0.5 && Math.abs(current.height - rect.height) < 0.5
          ? current
          : { width: rect.width, height: rect.height },
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const viewportInput = useMemo(
    () => ({
      width: layout.width,
      height: layout.height,
      viewportWidth: canvas.width,
      viewportHeight: canvas.height,
      padding: CANVAS_FIT_PADDING,
      minZoom,
      maxZoom,
    }),
    [layout.width, layout.height, canvas.width, canvas.height, minZoom, maxZoom],
  );

  const fitToView = useCallback(() => {
    const fitted = fitCrawlViewport(viewportInput);
    if (!fitted) return;
    setZoom(fitted.zoom);
    setPan({ x: fitted.x, y: fitted.y });
  }, [viewportInput, setZoom, setPan]);

  const rootNode = useMemo(() => layout.nodes.find((node) => node.isRoot) ?? null, [layout.nodes]);
  const initializedRef = useRef(false);
  const appliedSizeRef = useRef<CanvasSize>({ width: 0, height: 0 });

  useEffect(() => {
    if (canvas.width <= 0 || canvas.height <= 0) return;
    if (layout.width <= 0 || layout.height <= 0) return;
    if (initializedRef.current) {
      // A resized canvas re-fits only while the reader has not adjusted the view.
      const previous = appliedSizeRef.current;
      if (
        userAdjustedRef.current ||
        (previous.width === canvas.width && previous.height === canvas.height)
      ) {
        return;
      }
      fitToView();
      appliedSizeRef.current = canvas;
      return;
    }
    const initial = initialCrawlViewport({ ...viewportInput, root: rootNode });
    if (!initial) return;
    initializedRef.current = true;
    appliedSizeRef.current = canvas;
    setZoom(initial.zoom);
    setPan({ x: initial.x, y: initial.y });
  }, [canvas, layout.width, layout.height, viewportInput, rootNode, fitToView, setZoom, setPan]);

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

  // React registers wheel listeners as passive, so the canvas owns a native
  // non-passive listener: zooming the graph never scrolls the document.
  useEffect(() => {
    const canvasElement = canvasRef.current;
    if (!canvasElement) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      userAdjustedRef.current = true;
      onWheel(event);
    };
    canvasElement.addEventListener("wheel", handleWheel, { passive: false });
    return () => canvasElement.removeEventListener("wheel", handleWheel);
  }, [onWheel]);
  const handleFit = useCallback(() => {
    userAdjustedRef.current = false;
    fitToView();
  }, [fitToView]);
  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
        event.preventDefault();
        userAdjustedRef.current = true;
        nudgePan(event.key, 40);
      }
      if (event.key.toLowerCase() === "f") {
        event.preventDefault();
        handleFit();
      }
    },
    [nudgePan, handleFit],
  );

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
                  <ArrowUUpLeftIcon size={15} weight="bold" aria-hidden="true" />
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
              onSelect={onSelect}
              onOpenDetails={onOpenDetails}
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
