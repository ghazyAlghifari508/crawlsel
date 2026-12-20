import { describe, expect, it } from "vitest";
import { normalizeWheelDelta, wheelDeltaToZoomFactor } from "./use-canvas-zoom";

describe("canvas zoom math", () => {
  it("normalizes line- and page-based wheel events to pixels", () => {
    expect(normalizeWheelDelta({ deltaY: 3, deltaMode: 1 })).toBe(48);
    expect(normalizeWheelDelta({ deltaY: 1, deltaMode: 2 })).toBe(800);
    expect(normalizeWheelDelta({ deltaY: 120, deltaMode: 0 })).toBe(120);
  });

  it("rejects non-finite wheel deltas and bounds one gesture frame", () => {
    expect(normalizeWheelDelta({ deltaY: Number.NaN, deltaMode: 0 })).toBe(0);
    expect(normalizeWheelDelta({ deltaY: Number.POSITIVE_INFINITY, deltaMode: 0 })).toBe(0);
    expect(wheelDeltaToZoomFactor(Number.NaN)).toBe(1);
    expect(wheelDeltaToZoomFactor(0)).toBe(1);
    expect(wheelDeltaToZoomFactor(-100_000)).toBeLessThanOrEqual(1.6);
    expect(wheelDeltaToZoomFactor(100_000)).toBeGreaterThanOrEqual(1 / 1.6);
  });

  it("zooms in for upward scroll and out for downward scroll", () => {
    expect(wheelDeltaToZoomFactor(-120)).toBeGreaterThan(1);
    expect(wheelDeltaToZoomFactor(120)).toBeLessThan(1);
  });
});
