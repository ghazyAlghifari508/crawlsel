/** @registry part-of="aurora" */
import { mulberry32 } from "./bg-utils";

/** Pure utilities for the Aurora background: palettes, alpine ridge geometry, starfield, curtain math and pointer lean damping. */

export type AuroraVariant = "curtains" | "fields";
export type AuroraPalette = "arctic" | "violet" | "solar" | "ice";

export const AURORA_VARIANTS: readonly AuroraVariant[] = ["curtains", "fields"] as const;
export const AURORA_PALETTES: readonly AuroraPalette[] = [
  "arctic",
  "violet",
  "solar",
  "ice",
] as const;

export type Rgb = readonly [number, number, number];

export interface AuroraColors {
  skyTop: Rgb;
  skyMid: Rgb;
  skyHorizon: Rgb;
  curtainLow: Rgb;
  curtainMid: Rgb;
  curtainHigh: Rgb;
  ridgeTop: Rgb;
  ridgeBottom: Rgb;
}

export interface AuroraStar {
  /** Normalized x in [0, 1]. */
  x: number;
  /** Normalized y in [0, 1]. */
  y: number;
  /** Visual radius in CSS px (0.45 to 1.35). */
  r: number;
  /** Base opacity (0.14 to 0.78). */
  alpha: number;
  /** Twinkle phase offset in radians. */
  phase: number;
  /** Twinkle angular frequency in rad/s. */
  freq: number;
  /** Subtle tint: 0 = cool blue-white, 1 = warm starlight. */
  warmth: number;
}

export interface AuroraPointerState {
  /** Smoothed normalized pointer x in [0, 1]. */
  x: number;
  /** Smoothed normalized pointer y in [0, 1]. */
  y: number;
  /** Smoothed horizontal curtain lean in [-0.5, 0.5] (positive leans right). */
  lean: number;
  /** Smoothed presence factor in [0, 1] (0 when pointer is away). */
  energy: number;
}

export interface AuroraPointerTarget {
  x: number;
  y: number;
  active: boolean;
}

const PALETTES: Record<AuroraPalette, AuroraColors> = {
  // Boreal emerald-mint lower curtains feathering through muted teal into smoky plum-violet over a midnight alpine ridge.
  arctic: {
    skyTop: [8, 7, 16],
    skyMid: [18, 12, 31],
    skyHorizon: [11, 22, 27],
    curtainLow: [58, 194, 136],
    curtainMid: [28, 118, 92],
    curtainHigh: [56, 34, 96],
    ridgeTop: [8, 13, 21],
    ridgeBottom: [11, 18, 28],
  },
  // Deep plum-midnight sky with luminous orchid-magenta lower folds rising into indigo and ethereal northern teal tips.
  violet: {
    skyTop: [9, 7, 17],
    skyMid: [24, 12, 38],
    skyHorizon: [14, 14, 29],
    curtainLow: [188, 92, 224],
    curtainMid: [98, 70, 196],
    curtainHigh: [38, 130, 154],
    ridgeTop: [9, 10, 20],
    ridgeBottom: [12, 14, 25],
  },
  // Geomagnetic storm aurora: warm solar amber-gold hem lifting through rose-crimson into deep twilight plum.
  solar: {
    skyTop: [11, 7, 15],
    skyMid: [28, 13, 28],
    skyHorizon: [21, 13, 22],
    curtainLow: [228, 148, 80],
    curtainMid: [192, 74, 112],
    curtainHigh: [82, 38, 108],
    ridgeTop: [12, 9, 16],
    ridgeBottom: [15, 12, 20],
  },
  // Polar glacial ice: crisp cyan lower ribbons fading upward through arctic cobalt into polar periwinkle night.
  ice: {
    skyTop: [6, 9, 18],
    skyMid: [11, 19, 38],
    skyHorizon: [9, 24, 34],
    curtainLow: [78, 206, 226],
    curtainMid: [42, 126, 194],
    curtainHigh: [46, 62, 124],
    ridgeTop: [7, 13, 22],
    ridgeBottom: [9, 16, 27],
  },
};

/** Linear RGB interpolation clamped to [0, 1]. */
export function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

/** Formats an RGB tuple as modern CSS rgb() syntax. */
export function rgbCss(c: Rgb, alpha?: number): string {
  if (alpha === undefined) return `rgb(${c[0]} ${c[1]} ${c[2]})`;
  const a = Math.max(0, Math.min(1, alpha));
  return `rgb(${c[0]} ${c[1]} ${c[2]} / ${a.toFixed(3)})`;
}

/** Converts an RGB byte tuple to normalized [0..1] floats for WebGL uniforms. */
export function rgbNorm(c: Rgb): [number, number, number] {
  return [c[0] / 255, c[1] / 255, c[2] / 255];
}

/** Resolves a named aurora palette, optionally tinted by 1 to 3 custom RGB stops. */
export function resolveAuroraPalette(
  palette: AuroraPalette = "arctic",
  custom?: readonly Rgb[] | null,
): AuroraColors {
  const base = PALETTES[palette] ?? PALETTES.arctic;
  if (!custom || custom.length === 0) return base;
  const [c0, c1, c2] = custom;
  if (!c0) return base;
  if (custom.length === 1 || !c1) {
    return {
      ...base,
      curtainLow: c0,
      curtainMid: mixRgb(c0, base.skyMid, 0.42),
      curtainHigh: mixRgb(c0, base.skyMid, 0.72),
      skyHorizon: mixRgb(base.skyTop, c0, 0.14),
    };
  }
  if (custom.length === 2 || !c2) {
    return {
      ...base,
      curtainLow: c0,
      curtainMid: mixRgb(c0, c1, 0.5),
      curtainHigh: c1,
      skyHorizon: mixRgb(base.skyTop, c0, 0.14),
      skyMid: mixRgb(base.skyTop, c1, 0.24),
    };
  }
  return {
    ...base,
    curtainLow: c0,
    curtainMid: c1,
    curtainHigh: c2,
    skyHorizon: mixRgb(base.skyTop, c0, 0.14),
    skyMid: mixRgb(base.skyTop, c2, 0.22),
  };
}

/**
 * Soft alpine mountain ridge silhouette height in normalized screen Y (0 = top, 1 = bottom).
 * Forms a gentle valley on the lower-left (clean contrast stage for Hero typography) and rises
 * into a soft broad summit around x = 0.71 before sloping gracefully toward the right edge.
 */
export function ridgeYAt(x: number): number {
  const cx = Math.max(-0.2, Math.min(1.2, x));
  const mainPeak = 0.132 * Math.exp(-(((cx - 0.71) / 0.27) ** 2));
  const leftShoulder = 0.03 * Math.exp(-(((cx - 0.03) / 0.16) ** 2));
  const undulation = 0.012 * Math.sin(cx * 6.8 + 0.65) + 0.006 * Math.cos(cx * 13.2 - 0.4);
  return 0.602 - mainPeak - leftShoulder + undulation;
}

/** Deterministic night-sky starfield seeded by mulberry32. */
export function createStars(count: number, seed = 19): AuroraStar[] {
  const n = Math.max(0, Math.min(320, Math.round(count)));
  const rng = mulberry32(seed + 409);
  const stars: AuroraStar[] = [];
  for (let i = 0; i < n; i++) {
    // Concentrate slightly more stars in the upper two-thirds of the sky.
    const yRaw = rng();
    const y = yRaw ** 1.18 * 0.78;
    const bright = rng() ** 2.6;
    stars.push({
      x: rng(),
      y,
      r: 0.45 + bright * 0.95,
      alpha: 0.15 + bright * 0.62,
      phase: rng() * Math.PI * 2,
      freq: 0.5 + rng() * 1.4,
      warmth: rng(),
    });
  }
  return stars;
}

/**
 * Smoothly damps pointer lean and interaction energy toward the target pointer position.
 * Returns a fresh state without mutating the input; relaxes cleanly back to lean = 0 when inactive.
 */
export function stepPointerLean(
  state: AuroraPointerState,
  target: AuroraPointerTarget,
  dt: number,
): AuroraPointerState {
  const safeDt = Math.max(0.001, Math.min(0.05, Number.isFinite(dt) ? dt : 0.016));
  const posRate = 1 - Math.exp(-safeDt * 5.2);
  const energyRate = 1 - Math.exp(-safeDt * (target.active ? 5.5 : 2.6));
  const leanRate = 1 - Math.exp(-safeDt * (target.active ? 4.6 : 2.4));

  const tx = target.active ? Math.max(0, Math.min(1, target.x)) : 0.5;
  const ty = target.active ? Math.max(0, Math.min(1, target.y)) : 0.45;
  const nx = state.x + (tx - state.x) * posRate;
  const ny = state.y + (ty - state.y) * posRate;
  const targetEnergy = target.active ? 1 : 0;
  const energy = state.energy + (targetEnergy - state.energy) * energyRate;
  const targetLean = target.active ? (tx - 0.5) * 0.95 : 0;
  const lean = state.lean + (targetLean - state.lean) * leanRate;

  return {
    x: nx,
    y: ny,
    lean: Math.abs(lean) < 1e-4 && !target.active ? 0 : lean,
    energy: energy < 1e-4 && !target.active ? 0 : energy,
  };
}

/**
 * Evaluates a single curtain layer's undulating lower hem Y, fold brightness and ray height at x in [0, 1].
 * Used by the Canvas 2D fallback renderer and unit tests.
 */
export function evaluateCurtainColumn(
  x: number,
  t: number,
  layer: 0 | 1 | 2,
  pointerX: number,
  energy: number,
  density = 1,
): { hemY: number; strength: number; height: number } {
  const baseArc = 0.51 - 0.052 * Math.exp(-(((x - 0.7) / 0.35) ** 2));
  const layerOffset = layer === 0 ? -0.055 : layer === 1 ? 0.0 : 0.025;
  const wave =
    0.028 * Math.sin(x * (4.1 + layer * 1.4) + t * (0.16 + layer * 0.05) + layer * 1.7) +
    0.016 * Math.cos(x * (8.4 + layer * 2.1) - t * (0.11 + layer * 0.04) + layer * 2.4) +
    0.009 * Math.sin(x * 15.2 + t * 0.21);

  const ptrFocus = energy * Math.exp(-(((x - pointerX) / 0.34) ** 2));
  const hemY = baseArc + layerOffset + wave - 0.024 * ptrFocus;

  const freqScale = 0.8 + 0.35 * density;
  const foldA =
    0.5 + 0.5 * Math.sin(x * 11.5 * freqScale + t * (0.24 + layer * 0.06) + layer * 2.1);
  const foldB =
    0.5 +
    0.5 *
      Math.sin(
        x * 26.0 * freqScale - t * (0.18 + layer * 0.05) + Math.sin(x * 5.2 + t * 0.12) * 1.8,
      );
  const foldC = 0.5 + 0.5 * Math.cos(x * 46.0 * freqScale + t * 0.31 + layer * 1.3);
  const envelope = 0.52 + 0.48 * Math.sin(x * 4.4 - 0.5 + layer * 1.2 + t * 0.08);
  const raw = (0.44 * foldA + 0.36 * foldB + 0.2 * foldC) * envelope;
  const strength = Math.max(0, Math.min(1.25, raw ** 1.25 * (1 + 0.22 * ptrFocus)));
  const height = (layer === 0 ? 0.44 : layer === 1 ? 0.38 : 0.31) * (0.62 + 0.58 * strength);

  return { hemY, strength, height };
}

/** Static CSS gradient backdrop rendered immediately during SSR and before first canvas paint. */
export function auroraFallbackGradient(colors: AuroraColors, ridge: boolean): string {
  const sky = `linear-gradient(to bottom, ${rgbCss(colors.skyTop)} 0%, ${rgbCss(colors.skyMid)} 32%, ${rgbCss(colors.skyHorizon)} 56%, ${rgbCss(ridge ? colors.ridgeBottom : colors.skyTop)} 100%)`;
  const glow = `radial-gradient(ellipse 85% 34% at 54% 44%, ${rgbCss(colors.curtainLow, 0.22)} 0%, ${rgbCss(colors.curtainMid, 0.12)} 45%, transparent 78%)`;
  return `${glow}, ${sky}`;
}
