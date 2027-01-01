import type { Page } from "playwright";

/**
 * Waits, bounded, for pending stylesheets, web fonts and images. Lazy images are
 * requested so the preview does not show blanks below the fold; their original
 * `loading` attribute is restored afterwards.
 */
export async function settleVisualResources(
  page: Page,
  timeoutMs: number,
  maxResources?: number,
): Promise<void> {
  await page
    .evaluate(
      async ({ budget, maxResources }) => {
        const resources = {
          settled(element: Element) {
            const { promise, resolve } = Promise.withResolvers<void>();
            element.addEventListener("load", () => resolve(), { once: true });
            element.addEventListener("error", () => resolve(), { once: true });
            return promise;
          },
        };
        const lazy: HTMLImageElement[] = [];
        const pending: Array<Promise<unknown>> = [document.fonts.ready];
        for (const image of Array.from(document.images).slice(0, maxResources)) {
          if (image.loading === "lazy") {
            lazy.push(image);
            image.loading = "eager";
          }
          if (!image.complete) pending.push(resources.settled(image));
        }
        for (const link of Array.from(
          document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet" i]'),
        ).slice(0, maxResources)) {
          if (!link.sheet && !link.disabled) pending.push(resources.settled(link));
        }
        const deadline = Promise.withResolvers<void>();
        setTimeout(deadline.resolve, budget);
        await Promise.race([Promise.all(pending), deadline.promise]);
        for (const image of lazy) image.loading = "lazy";
      },
      { budget: timeoutMs, maxResources },
    )
    .catch(() => undefined);
}
