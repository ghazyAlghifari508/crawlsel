import { INSPIRATION_BY_ID, type InspirationReference } from "./inspiration-data";

/**
 * UI-11 reuses the UI-08 captures: editorial and portfolio references frame
 * the left side, commerce and SaaS references frame the right. No new imagery.
 */
export const FINAL_CTA_LEFT: readonly InspirationReference[] = [
  INSPIRATION_BY_ID.kinfolk,
  INSPIRATION_BY_ID.instrument,
  INSPIRATION_BY_ID.linear,
];

export const FINAL_CTA_RIGHT: readonly InspirationReference[] = [
  INSPIRATION_BY_ID.aesop,
  INSPIRATION_BY_ID["our-legacy"],
  INSPIRATION_BY_ID.resend,
];

/** Two finite carousel turns, then the composition settles. */
export const FINAL_CTA_LAST_STEP = 2;
export const FINAL_CTA_FIRST_HOLD_MS = 2800;
export const FINAL_CTA_STEP_MS = 5200;
