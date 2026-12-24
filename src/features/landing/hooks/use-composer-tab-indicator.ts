import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ScrapeMode } from "~/features/scrape/types/status";

interface ComposerTabIndicator {
  x: number;
  width: number;
}

interface ComposerTabIndicatorState {
  tabsRef: RefObject<HTMLDivElement | null>;
  indicator: ComposerTabIndicator | null;
  /** False until after the first paint, so the initial placement never animates. */
  animated: boolean;
}

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Measures the active tab relative to the tablist. CSS transitions the single
 * indicator between measurements, preserving the integrated contour instead
 * of swapping four independent active-button surfaces.
 */
export function useComposerTabIndicator(mode: ScrapeMode): ComposerTabIndicatorState {
  const tabsRef = useRef<HTMLDivElement>(null);
  const [indicator, setIndicator] = useState<ComposerTabIndicator | null>(null);
  const [animated, setAnimated] = useState(false);

  const measure = useCallback(() => {
    const tabs = tabsRef.current;
    if (!tabs) return;
    const active = tabs.querySelector<HTMLElement>(`[data-composer-tab="${mode}"]`);
    if (!active) return;
    const tabsRect = tabs.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    const next = { x: activeRect.left - tabsRect.left, width: activeRect.width };
    setIndicator((previous) =>
      previous && Math.abs(previous.x - next.x) < 0.5 && Math.abs(previous.width - next.width) < 0.5
        ? previous
        : next,
    );
  }, [mode]);

  useIsomorphicLayoutEffect(() => {
    measure();
  }, [measure]);

  useIsomorphicLayoutEffect(() => {
    const tabs = tabsRef.current;
    if (!tabs) return;

    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => measure());
    observer?.observe(tabs);
    for (const tab of tabs.querySelectorAll<HTMLElement>("[data-composer-tab]")) {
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
  }, [measure]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setAnimated(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return { tabsRef, indicator, animated };
}
