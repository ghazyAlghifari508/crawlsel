import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCanvasZoom } from "~/features/scrape/hooks/use-canvas-zoom";
import type { CrawlGraphNode } from "~/features/scrape/utils/crawl/graph";
import {
  type CrawlViewportSize,
  fitCrawlViewport,
  initialCrawlViewport,
  readSavedCrawlViewport,
  shiftViewportForResize,
  writeSavedCrawlViewport,
} from "~/features/scrape/utils/crawl/viewport";

const CANVAS_FIT_PADDING = 32;
const DRAG_THRESHOLD_PX = 4;
/**
 * Explicit Fit View must accommodate up to 50-page crawls (worst-case flat star
 * ~12,572px wide needs ~9% at 1216px canvas width); initial view stays at 100%.
 */
const CRAWL_MIN_ZOOM = 0.08;
const CRAWL_MAX_ZOOM = 1.8;

interface UseCrawlSitemapViewportOptions {
  scrapeId?: string;
  width: number;
  height: number;
  rootNode: CrawlGraphNode | null;
  fallbackFocus: CrawlGraphNode | null;
}

/**
 * Owns the sitemap canvas viewport lifecycle: measures the visible container,
 * initializes newly opened sitemaps at 100% zoom centered on the crawl root
 * (or restores a saved viewport scoped to the same `scrapeId`), keeps the
 * focal center anchored across resizes without changing zoom, and persists
 * manual pan/zoom/fit interactions per extraction result.
 */
export function useCrawlSitemapViewport({
  scrapeId,
  width,
  height,
  rootNode,
  fallbackFocus,
}: UseCrawlSitemapViewportOptions) {
  const [canvas, setCanvas] = useState<CrawlViewportSize>({ width: 0, height: 0 });
  const canvasRef = useRef<HTMLDivElement>(null);
  const scopeKey = scrapeId ?? "";
  const initializedForRef = useRef<string | null>(null);
  const appliedSizeRef = useRef<CrawlViewportSize>({ width: 0, height: 0 });
  const lastHiddenRef = useRef(false);
  const hasInteractedRef = useRef(false);
  const dirtyScopeRef = useRef<string | null>(null);
  const dragOriginRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const capturedPointerRef = useRef<{ target: EventTarget & Element; pointerId: number } | null>(
    null,
  );
  const draggedRef = useRef(false);
  const suppressNodeClickRef = useRef(false);
  const suppressResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  // Track hidden-tab transitions so returning from a background tab does not
  // apply a bogus resize delta (pattern adapted from n8n's useViewportAutoAdjust).
  useEffect(() => {
    if (typeof document === "undefined") return;
    lastHiddenRef.current = document.hidden;
    const handleVisibility = () => {
      if (document.hidden) lastHiddenRef.current = true;
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  // Measure only non-zero rects so hiding the Sitemap tab (display: none) never
  // discards the last real canvas dimensions or triggers a viewport reset.
  useEffect(() => {
    const element = canvasRef.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      if (typeof document !== "undefined" && document.hidden) {
        lastHiddenRef.current = true;
      }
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
      width,
      height,
      viewportWidth: canvas.width,
      viewportHeight: canvas.height,
      padding: CANVAS_FIT_PADDING,
      minZoom,
      maxZoom,
    }),
    [width, height, canvas.width, canvas.height, minZoom, maxZoom],
  );

  useEffect(() => {
    if (canvas.width <= 0 || canvas.height <= 0) return;
    if (width <= 0 || height <= 0) return;

    if (initializedForRef.current !== scopeKey) {
      dirtyScopeRef.current = null;
      const saved = readSavedCrawlViewport(scrapeId, minZoom, maxZoom);
      if (saved) {
        initializedForRef.current = scopeKey;
        appliedSizeRef.current = canvas;
        hasInteractedRef.current = true;
        setZoom(saved.zoom);
        setPan({ x: saved.x, y: saved.y });
        return;
      }
      const initial = initialCrawlViewport({
        ...viewportInput,
        root: rootNode,
        fallbackFocus,
      });
      if (!initial) return;
      initializedForRef.current = scopeKey;
      appliedSizeRef.current = canvas;
      hasInteractedRef.current = false;
      setZoom(initial.zoom);
      setPan({ x: initial.x, y: initial.y });
      return;
    }

    const previous = appliedSizeRef.current;
    if (previous.width === canvas.width && previous.height === canvas.height) return;
    appliedSizeRef.current = canvas;
    if (lastHiddenRef.current) {
      lastHiddenRef.current = typeof document !== "undefined" ? document.hidden : false;
      return;
    }
    if (hasInteractedRef.current) {
      dirtyScopeRef.current = scopeKey;
    }
    setPan((current) => shiftViewportForResize(current, previous, canvas));
  }, [
    canvas,
    width,
    height,
    scopeKey,
    scrapeId,
    viewportInput,
    rootNode,
    fallbackFocus,
    minZoom,
    maxZoom,
    setZoom,
    setPan,
  ]);

  useEffect(() => {
    if (
      !scrapeId ||
      !hasInteractedRef.current ||
      initializedForRef.current !== scopeKey ||
      dirtyScopeRef.current !== scopeKey
    ) {
      return;
    }
    dirtyScopeRef.current = null;
    writeSavedCrawlViewport(scrapeId, { zoom, x: pan.x, y: pan.y });
  }, [scrapeId, scopeKey, zoom, pan.x, pan.y]);

  const fitToView = useCallback(() => {
    const fitted = fitCrawlViewport(viewportInput);
    if (!fitted) return;
    hasInteractedRef.current = true;
    dirtyScopeRef.current = scopeKey;
    setZoom(fitted.zoom);
    setPan({ x: fitted.x, y: fitted.y });
  }, [viewportInput, scopeKey, setZoom, setPan]);

  useEffect(
    () => () => {
      if (suppressResetTimerRef.current !== null) {
        clearTimeout(suppressResetTimerRef.current);
      }
    },
    [],
  );

  const handlePointerDown = useCallback(
    (event: React.PointerEvent) => {
      if (suppressResetTimerRef.current !== null) {
        clearTimeout(suppressResetTimerRef.current);
        suppressResetTimerRef.current = null;
      }
      draggedRef.current = false;
      suppressNodeClickRef.current = false;
      if (startPan(event)) {
        dragOriginRef.current = {
          x: event.clientX,
          y: event.clientY,
          pointerId: event.pointerId,
        };
      }
    },
    [startPan],
  );

  const handlePointerMove = useCallback(
    (event: React.PointerEvent) => {
      const origin = dragOriginRef.current;
      if (!origin) return;
      const distance = Math.hypot(event.clientX - origin.x, event.clientY - origin.y);
      if (distance <= DRAG_THRESHOLD_PX) return;
      draggedRef.current = true;
      hasInteractedRef.current = true;
      dirtyScopeRef.current = scopeKey;
      if (!capturedPointerRef.current) {
        try {
          event.currentTarget.setPointerCapture?.(origin.pointerId);
          capturedPointerRef.current = {
            target: event.currentTarget,
            pointerId: origin.pointerId,
          };
        } catch {
          // Pointer may already be inactive after a touch cancel race.
        }
      }
      updatePan(event);
    },
    [scopeKey, updatePan],
  );

  const handlePointerEnd = useCallback(() => {
    const captured = capturedPointerRef.current;
    if (captured) {
      capturedPointerRef.current = null;
      try {
        if (captured.target.hasPointerCapture?.(captured.pointerId)) {
          captured.target.releasePointerCapture?.(captured.pointerId);
        }
      } catch {
        // Ignore release errors when the pointer is already gone.
      }
    }
    if (draggedRef.current) {
      draggedRef.current = false;
      suppressNodeClickRef.current = true;
      if (suppressResetTimerRef.current !== null) {
        clearTimeout(suppressResetTimerRef.current);
      }
      // Clear after the browser dispatches any trailing post-drag click so a
      // later keyboard Enter/Space on a node is never swallowed.
      suppressResetTimerRef.current = setTimeout(() => {
        suppressResetTimerRef.current = null;
        suppressNodeClickRef.current = false;
      }, 0);
    }
    dragOriginRef.current = null;
    endPan();
  }, [endPan]);

  const handleZoomIn = useCallback(() => {
    hasInteractedRef.current = true;
    dirtyScopeRef.current = scopeKey;
    zoomIn();
  }, [scopeKey, zoomIn]);

  const handleZoomOut = useCallback(() => {
    hasInteractedRef.current = true;
    dirtyScopeRef.current = scopeKey;
    zoomOut();
  }, [scopeKey, zoomOut]);

  const consumeNodeClickSuppression = useCallback(() => {
    if (!suppressNodeClickRef.current) return false;
    suppressNodeClickRef.current = false;
    return true;
  }, []);

  // React registers wheel listeners as passive, so the canvas owns a native
  // non-passive listener: zooming the graph never scrolls the document.
  useEffect(() => {
    const canvasElement = canvasRef.current;
    if (!canvasElement) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      hasInteractedRef.current = true;
      dirtyScopeRef.current = scopeKey;
      onWheel(event);
    };
    canvasElement.addEventListener("wheel", handleWheel, { passive: false });
    return () => canvasElement.removeEventListener("wheel", handleWheel);
  }, [scopeKey, onWheel]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
        event.preventDefault();
        hasInteractedRef.current = true;
        dirtyScopeRef.current = scopeKey;
        nudgePan(event.key, 40);
      }
      if (event.key.toLowerCase() === "f" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        fitToView();
      }
    },
    [scopeKey, nudgePan, fitToView],
  );

  return {
    canvasRef,
    zoom,
    pan,
    minZoom,
    maxZoom,
    handleZoomIn,
    handleZoomOut,
    handleFit: fitToView,
    handlePointerDown,
    handlePointerMove,
    handlePointerEnd,
    handleKeyDown,
    consumeNodeClickSuppression,
  };
}
