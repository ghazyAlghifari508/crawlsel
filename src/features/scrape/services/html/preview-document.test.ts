import { describe, expect, it } from "vitest";
import type { PreviewSnapshot } from "~/features/scrape/services/capture/preview-snapshot";
import { buildPreviewDocument } from "~/features/scrape/services/html/preview-document";
import type { FetchedAsset } from "~/lib/fetch-html";

const PAGE = "https://sample.example/";

function asset(path: string, contentType: string, body: string): [string, FetchedAsset] {
  const url = `${PAGE}${path}`;
  return [url, { body: Buffer.from(body), status: 200, contentType, finalUrl: url }];
}

function sheet(path: string) {
  const href = `${PAGE}${path}`;
  return { href, baseUrl: href, cssText: null, preferResponse: true, media: "", foreign: false };
}

describe("buildPreviewDocument budgets", () => {
  const snapshot: PreviewSnapshot = {
    marker: "__m_",
    html: '<head><style>__m_s0_</style><style>__m_s1_</style><style>__m_s2_</style></head><body><img src="__m_a0_"><img src="__m_a1_"></body>',
    sheets: [sheet("big.css"), sheet("gone.css"), sheet("ok.css")],
    declarations: [],
    assets: [`${PAGE}error.png`, `${PAGE}dot.gif`],
    forceLightScheme: false,
  };
  const resources = new Map([
    asset("big.css", "text/css", `.big{}${" ".repeat(1_600_000)}`),
    asset("ok.css", "text/css", ".ok{background:url(dot.gif)}"),
    // A 200 error page labeled as an image must never be embedded.
    asset("error.png", "image/png", "<!doctype html><p>not found</p>"),
    asset("dot.gif", "image/gif", "GIF89a-payload"),
  ]);

  it("omits oversized and mislabeled resources and reports each honestly", () => {
    const { html, report } = buildPreviewDocument(snapshot, resources);
    expect(html).not.toContain(".big{}");
    expect(html).toContain('.ok{background:url("data:image/gif;base64,');
    expect(html).toContain(`<img src="${PAGE}error.png">`);
    expect(html).toContain('<img src="data:image/gif;base64,');
    expect(report).toEqual({
      source: "snapshot",
      stylesheets: 3,
      missingStylesheets: 1,
      embeddedResources: 2,
      missingResources: 0,
      omittedResources: 2,
    });
  });
});
