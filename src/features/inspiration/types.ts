/**
 * UI-17 domain types for the public Inspiration gallery. The catalog is a
 * typed, version-controlled list; there is no database or CMS behind it.
 */

export const INSPIRATION_CATEGORIES = [
  "saas",
  "portfolio",
  "ecommerce",
  "editorial",
  "agency",
] as const;

export type InspirationCategory = (typeof INSPIRATION_CATEGORIES)[number];

/** `all` is the default gallery view and is never stored on a website. */
export type InspirationCategoryFilter = "all" | InspirationCategory;

export interface InspirationImage {
  src: string;
  width: number;
  height: number;
  alt: string;
}

/** Capture provenance kept in source and documented in the asset manifest. */
export interface InspirationProvenance {
  sourceUrl: string;
  capturedAt: string;
  viewport: string;
  permission: string;
}

export interface InspirationWebsite {
  slug: string;
  name: string;
  /** Canonical public URL of the referenced website. */
  url: string;
  /** Display domain, derived from `url` without a leading `www.`. */
  domain: string;
  category: InspirationCategory;
  thumbnail: InspirationImage;
  preview: InspirationImage;
  provenance: InspirationProvenance;
}

/** Validated `?category=` search state for the gallery route. */
export interface InspirationSearch {
  category?: InspirationCategory;
}

export function isInspirationCategory(value: unknown): value is InspirationCategory {
  return typeof value === "string" && (INSPIRATION_CATEGORIES as readonly string[]).includes(value);
}
