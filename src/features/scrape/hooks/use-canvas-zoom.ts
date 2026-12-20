import { type RefObject, useCallback, useEffect, useRef, useState } from "react";

const CANVAS_MIN_ZOOM = 0.54;
const CANVAS_MAX_ZOOM = 1.54;
const WHEEL_LINE_HEIGHT_PX = 16;
const WHEEL_PAGE_HEIGHT_PX = 800;
const WHEEL_ZOOM_SENSITIVITY_PX = 600;
const WHEEL_ZOOM_MAX_FRAME_FACTOR = 1.6;

interface UseCanvasZoomOptions {
  minZoom?: number;
  maxZoom?: number;
  initialZoom?: number;
  containerRef?: RefObject<HTMLElement | null>;
}

interface WheelDeltaLike {
  deltaY: number;
  deltaMode: number;
}

interface WheelLike extends WheelDeltaLike {
  clientX: number;
  clientY: number;
}

export function normalizeWheelDelta(event: WheelDeltaLike): number {
  if (!Number.isFinite(event.deltaY)) return 0;
  const scale =
    event.deltaMode === 1 ? WHEEL_LINE_HEIGHT_PX : event.deltaMode === 2 ? WHEEL_PAGE_HEIGHT_PX : 1;
  return event.deltaY * scale;
}

export function wheelDeltaToZoomFactor(deltaPixels: number): number {
  if (!Number.isFinite(deltaPixels) || deltaPixels === 0) return 1;
  const raw = Math.exp(-deltaPixels / WHEEL_ZOOM_SENSITIVITY_PX);
  if (!Number.isFinite(raw)) return 1;
  return Math.min(WHEEL_ZOOM_MAX_FRAME_FACTOR, Math.max(1 / WHEEL_ZOOM_MAX_FRAME_FACTOR, raw));
}

/** Canvas zoom and pan with bounded scale and frame-coalesced pointer updates. */
export function useCanvasZoom({
  minZoom = CANVAS_MIN_ZOOM,
  maxZoom = CANVAS_MAX_ZOOM,
  initialZoom = 1,
  containerRef,
}: UseCanvasZoomOptions = {}) {
  const clampZoom = useCallback(
    (value: number) =>
      Number.isFinite(value) ? Math.min(maxZoom, Math.max(minZoom, value)) : minZoom,
    [minZoom, maxZoom],
  );
  const [zoom, setZoomState] = useState(() => clampZoom(initialZoom));
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const isPanningRef = useRef(false);
  const zoomRef = useRef(zoom);
  const pendingPointerRef = useRef<{ x: number; y: number } | null>(null);
  const lastAppliedRef = useRef({ x: 0, y: 0 });
  const pendingZoomFactorRef = useRef(1);
  const zoomAnchorRef = useRef<{ x: number; y: number } | null>(null);
  const panRafRef = useRef<number | null>(null);
  const zoomRafRef = useRef<number | null>(null);

  const setZoom = useCallback(
    (value: number | ((prev: number) => number)) => {
      setZoomState((prev) => {
        const next = clampZoom(typeof value === "function" ? value(prev) : value);
        zoomRef.current = next;
        return next;
      });
    },
    [clampZoom],
  );

  useEffect(
    () => () => {
      if (panRafRef.current !== null) cancelAnimationFrame(panRafRef.current);
      if (zoomRafRef.current !== null) cancelAnimationFrame(zoomRafRef.current);
    },
    [],
  );

  const flushPan = useCallback(() => {
    panRafRef.current = null;
    const pending = pendingPointerRef.current;
    if (!pending) return;
    pendingPointerRef.current = null;
    const deltaX = pending.x - lastAppliedRef.current.x;
    const deltaY = pending.y - lastAppliedRef.current.y;
    if (deltaX === 0 && deltaY === 0) return;
    lastAppliedRef.current = { x: pending.x, y: pending.y };
    setPan((prev) => ({ x: prev.x + deltaX, y: prev.y + deltaY }));
  }, []);

  const flushZoom = useCallback(() => {
    zoomRafRef.current = null;
    const factor = pendingZoomFactorRef.current;
    pendingZoomFactorRef.current = 1;
    if (!Number.isFinite(factor) || factor === 1) return;
    const anchor = zoomAnchorRef.current;
    zoomAnchorRef.current = null;
    const previous = zoomRef.current;
    const next = clampZoom(previous * factor);
    zoomRef.current = next;
    if (anchor && next !== previous) {
      const ratio = next / previous;
      setPan((panPrev) => ({
        x: anchor.x - (anchor.x - panPrev.x) * ratio,
        y: anchor.y - (anchor.y - panPrev.y) * ratio,
      }));
    }
    setZoomState(next);
  }, [clampZoom]);

  const zoomIn = useCallback(() => setZoom((prev) => prev * 1.2), [setZoom]);
  const zoomOut = useCallback(() => setZoom((prev) => prev / 1.2), [setZoom]);

  const resetZoom = useCallback(() => {
    if (panRafRef.current !== null) {
      cancelAnimationFrame(panRafRef.current);
      panRafRef.current = null;
    }
    if (zoomRafRef.current !== null) {
      cancelAnimationFrame(zoomRafRef.current);
      zoomRafRef.current = null;
    }
    pendingPointerRef.current = null;
    pendingZoomFactorRef.current = 1;
    zoomAnchorRef.current = null;
    isPanningRef.current = false;
    zoomRef.current = clampZoom(initialZoom);
    setZoom(initialZoom);
    setPan({ x: 0, y: 0 });
  }, [initialZoom, setZoom, clampZoom]);

  const startPan = useCallback((event: React.PointerEvent) => {
    if (event.pointerType === "mouse" && event.buttons !== 1) return false;
    isPanningRef.current = true;
    pendingPointerRef.current = null;
    if (panRafRef.current !== null) {
      cancelAnimationFrame(panRafRef.current);
      panRafRef.current = null;
    }
    lastAppliedRef.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    return true;
  }, []);

  const updatePan = useCallback(
    (event: React.PointerEvent) => {
      if (!isPanningRef.current) return;
      pendingPointerRef.current = { x: event.clientX, y: event.clientY };
      if (panRafRef.current === null) {
        panRafRef.current = requestAnimationFrame(flushPan);
      }
    },
    [flushPan],
  );

  const endPan = useCallback(() => {
    isPanningRef.current = false;
    if (panRafRef.current !== null) {
      cancelAnimationFrame(panRafRef.current);
      panRafRef.current = null;
    }
    flushPan();
  }, [flushPan]);

  const onWheel = useCallback(
    (event: WheelLike) => {
      const deltaPixels = normalizeWheelDelta(event);
      const factor = wheelDeltaToZoomFactor(deltaPixels);
      if (factor === 1) return;
      pendingZoomFactorRef.current *= factor;
      if (!Number.isFinite(pendingZoomFactorRef.current)) {
        pendingZoomFactorRef.current = 1;
        return;
      }
      if (Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
        const container = containerRef?.current ?? null;
        const rect = container?.getBoundingClientRect();
        zoomAnchorRef.current = {
          x: rect ? event.clientX - rect.left : event.clientX,
          y: rect ? event.clientY - rect.top : event.clientY,
        };
      }
      if (zoomRafRef.current === null) {
        zoomRafRef.current = requestAnimationFrame(flushZoom);
      }
    },
    [containerRef, flushZoom],
  );

  const nudgePan = useCallback((key: string, step = 40) => {
    setPan((prev) => {
      switch (key) {
        case "ArrowUp":
          return { ...prev, y: prev.y + step };
        case "ArrowDown":
          return { ...prev, y: prev.y - step };
        case "ArrowLeft":
          return { ...prev, x: prev.x + step };
        case "ArrowRight":
          return { ...prev, x: prev.x - step };
        default:
          return prev;
      }
    });
  }, []);

  return {
    zoom,
    pan,
    setZoom,
    setPan,
    zoomIn,
    zoomOut,
    resetZoom,
    startPan,
    updatePan,
    endPan,
    nudgePan,
    onWheel,
    minZoom,
    maxZoom,
  };
}
