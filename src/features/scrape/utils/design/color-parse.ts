import Color from "colorjs.io";
import { lexer } from "css-tree";

export interface NormalizedColor {
  original: string;
  space: string;
  coordinates: (number | null)[];
  a: number;
  /** Exact 8-bit sRGB representation, when one exists. */
  hex: string | null;
  css: string;
  inSrgbGamut: boolean;
  /** XYZ D65 identity at numerical conversion precision, including alpha. */
  key: string;
  luminance: number;
  hasAlpha: boolean;
  isNoOp: boolean;
}

// Cache only bounded CSS values. Historical captures repeat inherited paint
// and custom properties thousands of times.
const cache = new Map<string, NormalizedColor | null>();
const CACHE_LIMIT = 2048;
const CONVERSION_PRECISION = 1e-10;

function parseColor(raw: string): NormalizedColor | null {
  if (!raw || raw.length > 2000 || !/^[\w\s#.,%()+\-/]+$/.test(raw)) return null;
  try {
    if (!lexer.matchProperty("color", raw).matched) return null;
    const color = new Color(raw);
    const coordinates = color.coords;
    if (!coordinates.every((value) => value === null || Number.isFinite(value))) return null;
    const a = color.alpha ?? 0;
    if (!Number.isFinite(a)) return null;
    // Missing channels render as zero outside interpolation (CSS Color 4).
    const resolved = new Color(
      color.space,
      [coordinates[0] ?? 0, coordinates[1] ?? 0, coordinates[2] ?? 0],
      a,
    );
    const srgb = resolved.to("srgb");
    const inSrgbGamut = resolved.inGamut("srgb", { epsilon: CONVERSION_PRECISION });
    const channels = srgb.coords.map((value) => (value ?? 0) * 255);
    const exactBytes =
      inSrgbGamut &&
      channels.every((value) => Math.abs(value - Math.round(value)) < CONVERSION_PRECISION * 255);
    const hex = exactBytes
      ? `#${channels.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`
      : null;
    const xyz = resolved.to("xyz-d65").coords;
    if (!xyz.every((value) => Number.isFinite(value))) return null;
    const key = `${xyz.map((value) => Math.round((value ?? 0) / CONVERSION_PRECISION)).join(",")}@${a}`;
    const css =
      hex && a === 1
        ? hex
        : hex && a < 1
          ? `rgba(${channels.map(Math.round).join(", ")}, ${a})`
          : raw;
    return {
      original: raw,
      space: color.spaceId,
      coordinates,
      a,
      hex,
      css,
      inSrgbGamut,
      key,
      luminance: resolved.luminance,
      hasAlpha: a < 1,
      isNoOp: a === 0,
    };
  } catch {
    return null;
  }
}

export function normalizeColor(raw: string): NormalizedColor | null {
  const value = raw.trim();
  if (value.length > 2000) return null;
  const cached = cache.get(value);
  if (cached !== undefined) return cached;
  const color = parseColor(value);
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(value, color);
  return color;
}
