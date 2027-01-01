/** Ephemeral screenshot associated with a single captured viewport. */
export interface DesignVisualCapture {
  image: Uint8Array;
  viewport: { width: number; height: number };
  regions: { mediaIndex: number; x: number; y: number; width: number; height: number }[];
}

export const DESIGN_VISUAL_MAX_BYTES = 150_000;
