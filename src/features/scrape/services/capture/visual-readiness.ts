import type { Page } from "playwright";

export interface VisualReadinessSummary {
  fontsReady: boolean;
  stylesheetsPending: number;
  imagesPending: number;
  layoutStable: boolean;
  readinessDurationMs: number;
}

/**
 * Waits, bounded, for pending stylesheets, web fonts, images and layout
 * stabilization. Lazy images are requested so the preview does not show blanks
 * below the fold; their original `loading` attribute is restored afterwards.
 */
export async function settleVisualResources(
  page: Page,
  timeoutMs: number,
  maxResources?: number,
): Promise<VisualReadinessSummary> {
  const startedAt = Date.now();
  const fallback: VisualReadinessSummary = {
    fontsReady: false,
    stylesheetsPending: 0,
    imagesPending: 0,
    layoutStable: false,
    readinessDurationMs: 0,
  };
  const summary = await page
    .evaluate(
      async ({ budget, maxResources }) => {
        const h = {
          settled(element: Element) {
            return new Promise<void>((resolve) => {
              element.addEventListener("load", () => resolve(), { once: true });
              element.addEventListener("error", () => resolve(), { once: true });
            });
          },
          measure(anchor: Element | null) {
            const rect = anchor?.getBoundingClientRect();
            return `${document.documentElement.scrollHeight}|${Math.round(rect?.width ?? 0)}|${Math.round(rect?.height ?? 0)}`;
          },
        };
        const lazy: HTMLImageElement[] = [];
        const images = Array.from(document.images).slice(0, maxResources);
        const stylesheets = Array.from(
          document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet" i]'),
        ).slice(0, maxResources);
        let fontsReady = false;
        const pending: Array<Promise<unknown>> = [
          document.fonts.ready.then(() => {
            fontsReady = true;
          }),
        ];
        try {
          for (const image of images) {
            if (image.loading === "lazy") {
              lazy.push(image);
              image.loading = "eager";
            }
            if (!image.complete) pending.push(h.settled(image));
          }
          for (const link of stylesheets) {
            if (!link.sheet && !link.disabled) pending.push(h.settled(link));
          }
          let timerId: number | undefined;
          const deadline = new Promise<void>((resolve) => {
            timerId = window.setTimeout(resolve, budget);
          });
          await Promise.race([Promise.all(pending), deadline]);
          if (timerId !== undefined) window.clearTimeout(timerId);
        } finally {
          for (const image of lazy) image.loading = "lazy";
        }

        // Bounded layout stabilization: confirm scrollHeight and main rect stop shifting.
        let layoutStable = false;
        const stabilityDeadline = performance.now() + Math.min(250, Math.max(80, budget / 4));
        const anchor = document.querySelector("main, header, h1, body");
        let previous = h.measure(anchor);
        for (let tick = 0; tick < 4 && performance.now() < stabilityDeadline; tick += 1) {
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          const current = h.measure(anchor);
          if (current === previous) {
            layoutStable = true;
            break;
          }
          previous = current;
        }
        return {
          fontsReady,
          stylesheetsPending: stylesheets.filter((link) => !link.sheet && !link.disabled).length,
          imagesPending: images.filter((image) => !image.complete).length,
          layoutStable,
        };
      },
      { budget: timeoutMs, maxResources },
    )
    .catch(() => fallback);
  return { ...summary, readinessDurationMs: Date.now() - startedAt };
}
