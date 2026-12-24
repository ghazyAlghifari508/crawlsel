/** @registry part-of="backgrounds-core" (trimmed to the Aurora dependency closure) */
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
