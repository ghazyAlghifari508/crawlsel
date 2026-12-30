import { describe, expect, it } from "vitest";
import { isTrackingResource, type TrackingEvidence } from "./tracking";

function evidence(url: string, overrides: Partial<TrackingEvidence> = {}): TrackingEvidence {
  return { urls: [url], sources: ["network"], width: null, height: null, ...overrides };
}

const PIXEL = { width: 1, height: 1 };

describe("isTrackingResource", () => {
  it("confirms the stored InsForge requests from request purpose and discovery context", () => {
    for (const url of [
      "https://px.ads.linkedin.com/insight_tag_errors.gif?v=2&pid=1&error=x",
      "https://tags.insforge.dev/data?v=1&event=page_view&dtdc=1",
      "https://tr.snapchat.com/p?pid=1&ev=PAGE_VIEW",
      "https://www.google.com/ccm/collect?tid=1&en=page_view",
      "https://www.google.com/rmkt/collect/123/?random=1",
      "https://www.google.co.id/pagead/1p-user-list/123/?random=1",
    ]) {
      expect(isTrackingResource(evidence(url)), url).toBe(true);
    }
  });

  it("recognizes a beacon by its redirect target", () => {
    expect(
      isTrackingResource({
        ...evidence("https://go.example.com/r"),
        urls: ["https://go.example.com/r", "https://www.facebook.com/tr/?id=1"],
      }),
    ).toBe(true);
  });

  it("never decides from a vendor domain, a pixel size or a suspicious URL alone", () => {
    for (const candidate of [
      evidence("https://media.licdn.com/dms/image/logo.png"),
      evidence("https://px.ads.linkedin.com/brand/logo.png"),
      evidence("https://www.google.com/images/branding/logo.png"),
      evidence("https://example.com/spacer.gif", PIXEL),
      evidence("https://example.com/blur?w=1&h=1&q=10", PIXEL),
      evidence("https://example.com/track/cover.jpg?cid=1&pid=2", { width: 640, height: 480 }),
      evidence("https://example.com/collect?cid=1&tid=2"),
    ]) {
      expect(isTrackingResource(candidate), candidate.urls[0]).toBe(false);
    }
    expect(isTrackingResource(evidence("https://example.com/collect?cid=1", PIXEL))).toBe(true);
  });

  it("needs a one-pixel size before excluding something the document references", () => {
    const url = "https://www.facebook.com/tr?id=1&ev=PageView";
    expect(isTrackingResource(evidence(url, { sources: ["img"] }))).toBe(false);
    expect(isTrackingResource(evidence(url, { sources: ["img", "network"], ...PIXEL }))).toBe(true);
    expect(isTrackingResource(evidence(url, { sources: ["img"], declaredPixel: true }))).toBe(true);
    expect(isTrackingResource(evidence(url, { sources: ["icon"], ...PIXEL }))).toBe(false);
    expect(
      isTrackingResource(
        evidence("https://example.com/collect?cid=1", { sources: ["img"], ...PIXEL }),
      ),
    ).toBe(false);
  });
});
