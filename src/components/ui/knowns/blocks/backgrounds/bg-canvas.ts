/** @registry part-of="backgrounds-core" (trimmed to the Aurora dependency closure) */
/** Browser helpers for the canvas backgrounds: theme colours as RGBA and DPR-aware sizing. */

/**
 * A CSS colour (a token like var(--foreground), color-mix, oklch…) resolved in `el`'s context to
 * [r, g, b, a] (0–255): read through a hidden probe, then painted on a 1×1 canvas so any colour space
 * comes back as sRGB bytes.
 */
export function resolveRgba(el: HTMLElement, css: string): [number, number, number, number] {
  const probe = document.createElement("span");
  probe.style.color = css;
  probe.style.display = "none";
  el.appendChild(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();
  const cv = document.createElement("canvas");
  cv.width = cv.height = 1;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [128, 128, 128, 255];
  ctx.fillStyle = computed || "rgb(128 128 128)";
  ctx.fillRect(0, 0, 1, 1);
  const d = ctx.getImageData(0, 0, 1, 1).data;
  return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0, d[3] ?? 0];
}

/**
 * How much `el` is drawn bigger or smaller than its layout size: CSS `zoom` on an ancestor (a docs preview at
 * 50%) or a scale transform. getBoundingClientRect is in screen px; CSS sizes and canvas drawing are not.
 */
export function drawScale(el: HTMLElement): number {
  const w = el.offsetWidth;
  const s = w ? el.getBoundingClientRect().width / w : 1;
  return s > 0 && Number.isFinite(s) ? s : 1;
}

/**
 * Sizes `cv` to `el`: `w`/`h` in the element's own CSS px (layout size, right under CSS zoom), and a backing
 * store of the size it is really drawn at on screen (`W`/`H`), so it stays crisp when zoomed out or in.
 * `dpr` is device px per CSS px for drawing (DPR capped at `maxDpr`, times any zoom).
 */
export function fitCanvas(
  cv: HTMLCanvasElement,
  el: HTMLElement,
  maxDpr = 2,
): { w: number; h: number; dpr: number; W: number; H: number } {
  const w = Math.max(1, Math.round(el.clientWidth));
  const h = Math.max(1, Math.round(el.clientHeight));
  const dpr = Math.min(maxDpr, window.devicePixelRatio || 1) * drawScale(el);
  const W = Math.round(w * dpr);
  const H = Math.round(h * dpr);
  if (cv.width !== W) cv.width = W;
  if (cv.height !== H) cv.height = H;
  cv.style.width = `${w}px`;
  cv.style.height = `${h}px`;
  return { w, h, dpr, W, H };
}
