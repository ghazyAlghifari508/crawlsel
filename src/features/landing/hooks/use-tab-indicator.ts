import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

interface TabIndicatorGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface TabIndicatorState {
  tabsRef: RefObject<HTMLDivElement | null>;
  indicator: TabIndicatorGeometry | null;
  /** False until after the first paint, so the initial placement never animates. */
  animated: boolean;
}

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Measures the active tab relative to the tablist. CSS transitions the single
 * indicator between measurements, so one element owns the active underline or
 * surface instead of swapping independent active-button styles. The vertical
 * geometry lets a wrapped tab list keep the indicator on the selected row.
 */
export function useTabIndicator<T extends string>(
  value: T,
  attribute: `data-${string}`,
): TabIndicatorState {
  const tabsRef = useRef<HTMLDivElement>(null);
  const [indicator, setIndicator] = useState<TabIndicatorGeometry | null>(null);
  const [animated, setAnimated] = useState(false);

  const measure = useCallback(() => {
    const tabs = tabsRef.current;
    if (!tabs) return;
    const active = tabs.querySelector<HTMLElement>(`[${attribute}="${value}"]`);
    if (!active) return;
    const tabsRect = tabs.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    const next = {
      x: activeRect.left - tabsRect.left,
      y: activeRect.top - tabsRect.top,
      width: activeRect.width,
      height: activeRect.height,
    };
    setIndicator((previous) =>
      previous &&
      Math.abs(previous.x - next.x) < 0.5 &&
      Math.abs(previous.y - next.y) < 0.5 &&
      Math.abs(previous.width - next.width) < 0.5 &&
      Math.abs(previous.height - next.height) < 0.5
        ? previous
        : next,
    );
  }, [attribute, value]);

  useIsomorphicLayoutEffect(() => {
    measure();
  }, [measure]);

  useIsomorphicLayoutEffect(() => {
    const tabs = tabsRef.current;
    if (!tabs) return;

    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => measure());
    observer?.observe(tabs);
    for (const tab of tabs.querySelectorAll<HTMLElement>(`[${attribute}]`)) {
      observer?.observe(tab);
    }
    window.addEventListener("resize", measure);

    let cancelled = false;
    if (document.fonts) {
      void document.fonts.ready.then(() => {
        if (!cancelled) measure();
      });
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [attribute, measure]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setAnimated(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return { tabsRef, indicator, animated };
}
