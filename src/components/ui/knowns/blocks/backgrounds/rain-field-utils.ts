/** @registry part-of="rain-field" */
/**
 * Vendored Knowns UI Rain Field helpers: seeded streaks, three depth layers,
 * and the fade of each lit tail cell. Extracted next to the component so the
 * shared backgrounds-core helpers stay focused on Aurora and Dither Field.
 */
import { mulberry32 } from "./bg-utils";

export interface RainStreak {
  /** Grid column the streak falls down. */
  col: number;
  /** Head position in CSS px from the top. Starts above the field for a streak that has not arrived yet. */
  y: number;
  /** Fall speed in CSS px per second. */
  speed: number;
  /** Tail length in CSS px. */
  len: number;
  /** Head brightness, 0.25 to 1: far layers are dimmer. */
  glow: number;
  /** Depth layer: 0 near, 1 middle, 2 far. Far streaks fall slower and dimmer. */
  layer: 0 | 1 | 2;
}

/** Speed and brightness of the three depth layers. */
export const RAIN_LAYERS = [
  { speed: 1, glow: 1 },
  { speed: 0.7, glow: 0.62 },
  { speed: 0.45, glow: 0.38 },
] as const;

/** About one streak per two columns at medium density, never fewer than three. */
export function rainCount(cols: number, density = 1): number {
  return Math.max(3, Math.min(cols, Math.round(cols * 0.5 * density)));
}

function rainStreak(rng: () => number, cols: number, range: [number, number]): RainStreak {
  const [lo, hi] = range;
  const r = rng();
  const layer: 0 | 1 | 2 = r < 0.3 ? 0 : r < 0.65 ? 1 : 2;
  return {
    col: Math.floor(rng() * Math.max(1, cols)),
    y: 0,
    speed: (60 + rng() * 200) * RAIN_LAYERS[layer].speed,
    len: lo + rng() * Math.max(0, hi - lo),
    glow: (0.7 + rng() * 0.3) * RAIN_LAYERS[layer].glow,
    layer,
  };
}

/** Starting streaks spread over the whole height for a full first/still frame. */
export function makeRain(
  n: number,
  cols: number,
  h: number,
  range: [number, number],
  seed = 17,
): RainStreak[] {
  const rng = mulberry32(seed);
  return Array.from({ length: n }, () => {
    const s = rainStreak(rng, cols, range);
    s.y = rng() * (h + s.len);
    return s;
  });
}

/**
 * Moves every streak down by speed × dt in place. A streak whose tail has left
 * the bottom returns above the top as a fresh column, speed, and length.
 */
export function stepRain(
  streaks: RainStreak[],
  dt: number,
  h: number,
  cols: number,
  range: [number, number],
  rng: () => number,
): void {
  for (const s of streaks) {
    s.y += s.speed * dt;
    if (s.y - s.len > h) {
      const n = rainStreak(rng, cols, range);
      s.col = n.col;
      s.speed = n.speed;
      s.len = n.len;
      s.glow = n.glow;
      s.layer = n.layer;
      s.y = -rng() * h * 0.25;
    }
  }
}

/** Tail brightness at d (0 at the head, 1 at the tail end). */
export function rainAlpha(d: number): number {
  const t = Math.min(1, Math.max(0, 1 - d));
  return t ** 1.6;
}
