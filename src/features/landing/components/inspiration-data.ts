/**
 * Landing marquee rows for the UI-08 website inspiration showcase.
 *
 * The references themselves live in the UI-17 Inspiration catalogue
 * (`src/features/inspiration/catalog.ts`), so the landing section and the
 * public gallery share one manifest and one set of WebP assets under
 * `public/showcase/inspiration/`. Capture method, dimensions and permission
 * notes are recorded in docs/showcase/manifest.md.
 */
import { INSPIRATION_WEBSITES } from "~/features/inspiration/catalog";
import type { InspirationWebsite } from "~/features/inspiration/types";

export type InspirationDirection = "left" | "right";

export interface InspirationRow {
  id: InspirationDirection;
  references: readonly InspirationWebsite[];
}

const HALF = Math.ceil(INSPIRATION_WEBSITES.length / 2);

/** Two editorial sequences; row two reverses direction and starts offset. */
export const INSPIRATION_ROWS: readonly InspirationRow[] = [
  { id: "left", references: INSPIRATION_WEBSITES.slice(0, HALF) },
  { id: "right", references: INSPIRATION_WEBSITES.slice(HALF) },
];
