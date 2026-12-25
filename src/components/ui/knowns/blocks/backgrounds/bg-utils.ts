/** @registry part-of="backgrounds-core" (trimmed to the Aurora and Dither Field dependency closure) */
import type { CSSProperties, ReactNode } from "react";

/** Pure helpers shared by the backgrounds: colour tokens, fade masks, density and seeded randomness. */

export type BgDensity = "low" | "medium" | "high" | number;

/** Where the background stays visible; it fades out everywhere else. */
export type BgMask = "none" | "radial" | "top" | "bottom" | "edges";

/**
 * A quiet zone for your content, so body copy stays readable on top of the pattern. "center" fades the pattern
 * out in an ellipse behind a centred block (a hero); "band" clears a horizontal stripe through the middle;
 * "none" leaves the pattern as it is. It stacks with `mask`: both must let the pattern through.
 */
export type BgFocus = "none" | "center" | "band";

/** Shared props of every background. */
export interface BackgroundProps {
  /** How much is drawn: "low" | "medium" | "high", or a multiplier (0.25–3). Default "medium". */
  density?: BgDensity;
  /** Motion speed multiplier. 0 holds still. Default 1. */
  speed?: number;
  /** A theme token ("foreground", "primary", "muted-foreground", "ring", "chart-1"…), a CSS variable ("--brand") or any CSS colour. */
  color?: string;
  /** Fade mask. Default "radial". */
  mask?: BgMask;
  /** Quiet zone behind your content: "center", "band" or "none" (default). Keeps body copy at AA contrast. */
  focus?: BgFocus;
  /** Overall strength, 0–1.5. Default 1. */
  intensity?: number;
  /** Stops the motion (it also stops offscreen, in hidden tabs and with prefers-reduced-motion). */
  paused?: boolean;
  className?: string;
  style?: CSSProperties;
  /** Content drawn above the background. */
  children?: ReactNode;
}

const TOKENS = {
  foreground: true,
  background: true,
  primary: true,
  "primary-foreground": true,
  "muted-foreground": true,
  "accent-foreground": true,
  ring: true,
  border: true,
  "chart-1": true,
  "chart-2": true,
  "chart-3": true,
  "chart-4": true,
  "chart-5": true,
} satisfies Record<string, true>;

/** A theme token name or CSS variable becomes var(--…); anything else is used as a CSS colour. */
export function tokenColor(color: string | undefined, fallback = "foreground"): string {
  const c = (color ?? fallback).trim();
  if (c.startsWith("--")) return `var(${c})`;
  if (Object.hasOwn(TOKENS, c)) return `var(--${c})`;
  return c;
}

/** `color` at `alpha` (0–1), through color-mix so tokens in any colour space work. */
export function withAlpha(color: string, alpha: number): string {
  const pct = Math.round(Math.min(1, Math.max(0, alpha)) * 1000) / 10;
  return `color-mix(in oklab, ${color} ${pct}%, transparent)`;
}

/** mask-image for a fade mask, or undefined for "none". */
export function maskImage(mask: BgMask = "radial"): string | undefined {
  switch (mask) {
    case "none":
      return undefined;
    case "top":
      return "linear-gradient(to bottom, #000 0%, #000 35%, transparent 100%)";
    case "bottom":
      return "linear-gradient(to top, #000 0%, #000 35%, transparent 100%)";
    case "edges":
      return "linear-gradient(to right, transparent, #000 14%, #000 86%, transparent), linear-gradient(to bottom, transparent, #000 14%, #000 86%, transparent)";
    default:
      return "radial-gradient(ellipse 70% 65% at 50% 45%, #000 35%, transparent 100%)";
  }
}

/** mask-image for the focus zone: transparent where the content sits, opaque (pattern visible) around it. */
export function focusImage(focus: BgFocus = "none"): string | undefined {
  switch (focus) {
    case "center":
      return "radial-gradient(ellipse 48% 46% at 50% 50%, transparent 62%, #000 100%)";
    case "band":
      return "linear-gradient(to bottom, #000 0%, #000 18%, transparent 34%, transparent 74%, #000 90%, #000 100%)";
    default:
      return undefined;
  }
}

/** The mask-image of a background: its fade mask and focus zone, stacked. */
export function bgMaskImage(mask: BgMask = "radial", focus: BgFocus = "none"): string | undefined {
  const parts = [maskImage(mask), focusImage(focus)].filter((part): part is string =>
    Boolean(part),
  );
  return parts.length ? parts.join(", ") : undefined;
}

/** Stacked masks (edges, or any mask with a focus zone) must intersect, not add. */
export function maskComposite(
  mask: BgMask = "radial",
  focus: BgFocus = "none",
): string | undefined {
  return mask === "edges" || (mask !== "none" && focus !== "none") ? "intersect" : undefined;
}

/** Density as a multiplier. */
export function densityScale(density: BgDensity = "medium"): number {
  if (typeof density === "number")
    return Number.isFinite(density) ? Math.min(3, Math.max(0.25, density)) : 1;
  return density === "low" ? 0.7 : density === "high" ? 1.45 : 1;
}

/** Speed as a multiplier, 0 meaning still. */
export function speedScale(speed = 1): number {
  return Number.isFinite(speed) ? Math.min(4, Math.max(0, speed)) : 1;
}

/** Clamped intensity. */
export function intensityScale(intensity = 1): number {
  return Number.isFinite(intensity) ? Math.min(1.5, Math.max(0, intensity)) : 1;
}

/** Small seeded PRNG (mulberry32): the same seed draws the same picture on server and client. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ── Dither field ── */

/**
 * Ordered-dither thresholds: the n×n Bayer matrix (n = 2, 4 or 8), row-major, normalised to (0, 1) as
 * (v + 0.5) / n². A cell is on when its intensity is above its threshold.
 */
export function bayerMatrix(n: 2 | 4 | 8 = 8): Float32Array {
  let m = [0, 2, 3, 1];
  let size = 2;
  while (size < n) {
    const next = new Array<number>(size * 2 * size * 2);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const v = 4 * (m[y * size + x] ?? 0);
        next[y * 2 * size + x] = v;
        next[y * 2 * size + x + size] = v + 2;
        next[(y + size) * 2 * size + x] = v + 3;
        next[(y + size) * 2 * size + x + size] = v + 1;
      }
    m = next;
    size *= 2;
  }
  const out = new Float32Array(n * n);
  for (let i = 0; i < out.length; i++) out[i] = ((m[i] ?? 0) + 0.5) / (n * n);
  return out;
}

/**
 * Ordered dither of one channel value (0 to 255) to one of `levels` evenly spaced steps (2 to 8). `t` is
 * the Bayer threshold in (0, 1). The step is floor(v / 255 * (levels - 1) + t), so a value between two
 * steps lands on the upper one for a share of cells equal to its distance from the lower one.
 */
export function ditherChannel(v: number, t: number, levels: number): number {
  const n = Math.max(2, Math.min(8, Math.round(levels))) - 1;
  const step = Math.min(n, Math.floor((Math.max(0, Math.min(255, v)) / 255) * n + t));
  return Math.round((step / n) * 255);
}

/** How an image is thresholded: each RGB channel on its own, or the luminance only (chroma kept as it is). */
export type DitherTone = "channel" | "luma";

/**
 * Dithers an RGBA image in place, one Bayer threshold per cell. "channel" quantises R, G and B separately
 * against it: colour is limited to a palette, but near a step the channels can round in different
 * directions, which shows as pink or green speckle. "luma" dithers only the luminance (Rec. 709) and
 * rescales the cell's own colour to that brightness, so the hue never flips between neighbours and only the
 * lightness is patterned. Alpha is left alone. `thr` is a bayerMatrix of size `matrix`.
 */
export function ditherImage(
  data: Uint8ClampedArray,
  cols: number,
  rows: number,
  thr: Float32Array,
  matrix: 2 | 4 | 8,
  levels: number,
  tone: DitherTone = "channel",
): void {
  const m = matrix - 1;
  const shift = matrix === 8 ? 3 : matrix === 4 ? 2 : 1;
  for (let y = 0; y < rows; y++) {
    const row = (y & m) << shift;
    for (let x = 0; x < cols; x++) {
      const t = thr[row + (x & m)] ?? 0.5;
      const i = (y * cols + x) * 4;
      const r = data[i] ?? 0;
      const g = data[i + 1] ?? 0;
      const b = data[i + 2] ?? 0;
      if (tone === "luma") {
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const d = ditherChannel(l, t, levels);
        if (l < 1) {
          data[i] = data[i + 1] = data[i + 2] = d;
        } else {
          // Scale the colour to the dithered brightness. Past white the channels clip, so push the
          // excess into the others as grey rather than let one channel carry the hue.
          const k = d / l;
          const rr = r * k;
          const gg = g * k;
          const bb = b * k;
          const over = Math.max(0, Math.max(rr, gg, bb) - 255);
          const lift = over / 3;
          data[i] = Math.min(255, Math.round(rr + lift));
          data[i + 1] = Math.min(255, Math.round(gg + lift));
          data[i + 2] = Math.min(255, Math.round(bb + lift));
        }
      } else {
        data[i] = ditherChannel(r, t, levels);
        data[i + 1] = ditherChannel(g, t, levels);
        data[i + 2] = ditherChannel(b, t, levels);
      }
    }
  }
}

/**
 * Where an image lands in a box: [x, y, w, h] in the box's units. "cover" fills the box and crops, "contain"
 * fits inside it. `pos` is the focal point as fractions of the free space; [0.5, 0.5] is centred.
 */
export function imageRect(
  imgW: number,
  imgH: number,
  boxW: number,
  boxH: number,
  fit: "cover" | "contain" = "cover",
  pos: [number, number] = [0.5, 0.5],
): [number, number, number, number] {
  if (imgW <= 0 || imgH <= 0 || boxW <= 0 || boxH <= 0)
    return [0, 0, Math.max(0, boxW), Math.max(0, boxH)];
  const k =
    fit === "cover" ? Math.max(boxW / imgW, boxH / imgH) : Math.min(boxW / imgW, boxH / imgH);
  const w = imgW * k;
  const h = imgH * k;
  const px = Math.max(0, Math.min(1, pos[0]));
  const py = Math.max(0, Math.min(1, pos[1]));
  // + 0 turns a -0 (free space times a 0 focal point) into 0.
  return [(boxW - w) * px + 0, (boxH - h) * py + 0, w, h];
}

/** Soft radial falloff: 1 at the centre, easing to 0 at `radius`. */
export function glowFalloff(dist: number, radius: number): number {
  if (radius <= 0 || dist >= radius) return 0;
  const t = 1 - dist / radius;
  return t * t * (3 - 2 * t);
}

/**
 * Like holeField, for many boxes (in dots): 0 inside the copy, easing to 1 across `feather`.
 * The edge is one soft shape, not per-line boxes: each box is a rounded rectangle (signed distance with
 * corner radius `round`), and nearby boxes melt together with a smooth minimum of width `smooth`, so the
 * lines of a paragraph, its buttons and a chip below form one organic contour. Each box only touches the
 * dots within reach, so measuring stays cheap with dozens of lines.
 */
export function holeFieldRects(
  cols: number,
  rows: number,
  boxes: [number, number, number, number][],
  feather: number,
  o: { round?: number; smooth?: number } = {},
): Float32Array {
  const f = Math.max(1e-6, feather);
  const k = Math.max(0, o.smooth ?? f * 0.75);
  const dist = new Float32Array(cols * rows).fill(Infinity);
  const reach = f + k;
  for (const [bx0, by0, bx1, by1] of boxes) {
    const hw = (bx1 - bx0) / 2;
    const hh = (by1 - by0) / 2;
    const cx = bx0 + hw;
    const cy = by0 + hh;
    const r = Math.max(0, Math.min(o.round ?? f * 0.25, hw, hh));
    const x0 = Math.max(0, Math.floor(bx0 - reach));
    const x1 = Math.min(cols - 1, Math.ceil(bx1 + reach));
    const y0 = Math.max(0, Math.floor(by0 - reach));
    const y1 = Math.min(rows - 1, Math.ceil(by1 + reach));
    for (let y = y0; y <= y1; y++) {
      const qy = Math.abs(y + 0.5 - cy) - (hh - r);
      for (let x = x0; x <= x1; x++) {
        const qx = Math.abs(x + 0.5 - cx) - (hw - r);
        // Rounded-rectangle signed distance: negative inside, 0 on the edge.
        const s = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
        const i = y * cols + x;
        const a = dist[i] ?? Infinity;
        if (a === Infinity || k === 0) {
          if (s < a) dist[i] = s;
          continue;
        }
        // Polynomial smooth minimum: melts boxes closer than k into one shape.
        const h = Math.max(k - Math.abs(a - s), 0) / k;
        dist[i] = Math.min(a, s) - h * h * k * 0.25;
      }
    }
  }
  const hole = new Float32Array(cols * rows);
  for (let i = 0; i < hole.length; i++) {
    const d = Math.min(1, Math.max(0, (dist[i] ?? 0) / f));
    hole[i] = d * d * (3 - 2 * d);
  }
  return hole;
}

/** Size of the working copy of a picture: the same shape, its longest side no more than `max`. Never enlarges. */
export function workingSize(w: number, h: number, max: number) {
  const k = Math.min(1, max / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)), scaled: k < 1 };
}
