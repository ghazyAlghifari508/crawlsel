/**
 * Canonical Solid Carousel mark geometry (UI-14).
 *
 * Three solid page silhouettes: one dominant upright central page and two
 * angled supporting pages. The conceptual 160x130 reference was refined into
 * explicit rounded paths with transparent gaps; no stroke or background is
 * used for separation. The compact geometry widens those gaps and enlarges the
 * pages for 16–20px rendering. Static brand assets mirror these exact paths.
 */

export type BrandLogoVariant = "brand" | "monochrome-light" | "monochrome-dark";

interface BrandMarkGeometry {
  viewBox: string;
  width: number;
  height: number;
  center: string;
  left: string;
  right: string;
}

const DEFAULT_GEOMETRY: BrandMarkGeometry = {
  viewBox: "19.5 19 121 88",
  width: 121,
  height: 88,
  center: "M64 19H96A7 7 0 0 1 103 26V100A7 7 0 0 1 96 107H64A7 7 0 0 1 57 100V26A7 7 0 0 1 64 19Z",
  left: "M43.94 30.39L21.94 41.74A4.5 4.5 0 0 0 19.5 45.74V99.61A4.5 4.5 0 0 0 26.06 103.61L48.06 92.26A4.5 4.5 0 0 0 50.5 88.26V34.39A4.5 4.5 0 0 0 43.94 30.39Z",
  right:
    "M116.06 30.39L138.06 41.74A4.5 4.5 0 0 1 140.5 45.74V99.61A4.5 4.5 0 0 1 133.94 103.61L111.94 92.26A4.5 4.5 0 0 1 109.5 88.26V34.39A4.5 4.5 0 0 1 116.06 30.39Z",
};

const COMPACT_GEOMETRY: BrandMarkGeometry = {
  viewBox: "11.5 13 137 104",
  width: 137,
  height: 104,
  center:
    "M63.5 13H96.5A7.5 7.5 0 0 1 104 20.5V109.5A7.5 7.5 0 0 1 96.5 117H63.5A7.5 7.5 0 0 1 56 109.5V20.5A7.5 7.5 0 0 1 63.5 13Z",
  left: "M37.43 33.27L14.43 45.45A5.5 5.5 0 0 0 11.5 50.31V107.87A5.5 5.5 0 0 0 19.57 112.73L42.57 100.55A5.5 5.5 0 0 0 45.5 95.69V38.13A5.5 5.5 0 0 0 37.43 33.27Z",
  right:
    "M122.57 33.27L145.57 45.45A5.5 5.5 0 0 1 148.5 50.31V107.87A5.5 5.5 0 0 1 140.43 112.73L117.43 100.55A5.5 5.5 0 0 1 114.5 95.69V38.13A5.5 5.5 0 0 1 122.57 33.27Z",
};

/** Below this rendered height the compact optical geometry takes over. */
const BRAND_MARK_COMPACT_MAX_SIZE = 20;

/**
 * Production brand colors. The center keeps the approved #B54CDB reference;
 * supporting pages are lifted from #783097 to #8F3CB7 so they stay visible on
 * the #0D0D0D application surface (3.24:1) while remaining a restrained tonal
 * step from the center. Monochrome variants rely only on the transparent gaps.
 */
export const BRAND_MARK_COLORS: Record<BrandLogoVariant, { center: string; support: string }> = {
  brand: { center: "#b54cdb", support: "#8f3cb7" },
  "monochrome-light": { center: "#f4f4f5", support: "#f4f4f5" },
  "monochrome-dark": { center: "#161616", support: "#161616" },
};

export function selectBrandMarkGeometry(size: number): BrandMarkGeometry {
  return size <= BRAND_MARK_COMPACT_MAX_SIZE ? COMPACT_GEOMETRY : DEFAULT_GEOMETRY;
}

export function brandMarkAspectRatio(geometry: BrandMarkGeometry): number {
  return geometry.width / geometry.height;
}
