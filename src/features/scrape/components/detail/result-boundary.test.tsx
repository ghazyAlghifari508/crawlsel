// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { copy } from "~/config/copy";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import type { CrawlPageSummary } from "~/features/scrape/types/crawl";
import type { ScrapeImageDetail } from "~/features/scrape/types/detail";
import { ResultBoundary } from "./result-boundary";

afterEach(cleanup);

function image(status: "completed" | "failed"): ScrapeImageDetail {
  return {
    id: "image-1",
    url: "https://images.example.com/pixel.png",
    pageUrl: "https://example.com/gallery",
    artifactId: status === "completed" ? "artifact-1" : null,
    failureCode: status === "failed" ? "INVALID_IMAGE" : null,
    httpStatus: status === "failed" ? 200 : 200,
    format: status === "completed" ? "png" : null,
    width: status === "completed" ? 1 : null,
    height: status === "completed" ? 1 : null,
    classification: status === "completed" ? "logo" : null,
    evidence: { sources: ["img"], alt: "Company logo" },
    status,
    error: status === "failed" ? "Image content is invalid." : null,
  };
}

function detail(status: ScrapeDetail["status"], images: ScrapeImageDetail[]): ScrapeDetail {
  return {
    id: "scrape-1",
    sourceUrl: "https://example.com/gallery",
    domain: "example.com",
    title: null,
    mode: "images",
    status,
    metadata: { mode: "images", imageOutcome: status === "failed" ? "all-failed" : "partial" },
    createdAt: "2026-12-21T00:00:00.000Z",
    updatedAt: "2026-12-21T00:00:05.000Z",
    artifacts: images.flatMap((item) =>
      item.artifactId
        ? [
            {
              id: item.artifactId,
              kind: "image" as const,
              contentType: "image/png",
              byteLength: 68,
              sha256: "1".padStart(64, "0"),
              createdAt: "2026-12-21T00:00:00.000Z",
            },
          ]
        : [],
    ),
    images,
    pages: [],
    crawlScope: null,
    document: null,
  };
}

describe("ResultBoundary image outcomes", () => {
  it("renders the gallery for a completed image result", () => {
    const { container } = render(
      <ResultBoundary detail={detail("completed", [image("completed")])} />,
    );
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "/api/scrape/scrape-1/artifact/artifact-1",
    );
    expect(container.textContent).toContain("pixel.png");
    expect(container.textContent).toContain("1 × 1 · 68 B");
    expect(container.textContent).toContain("PNG · logo");
  });

  it("keeps failed image evidence visible without showing a broken thumbnail", () => {
    const { container } = render(<ResultBoundary detail={detail("failed", [image("failed")])} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).not.toContain(image("failed").url);
    fireEvent.click(
      screen.getByRole("button", { name: copy.imagesResult.unavailableOnlyCount(1) }),
    );
    expect(document.querySelector('a[href="https://images.example.com/pixel.png"]')).not.toBeNull();
    expect(document.body.textContent).toContain(
      copy.imagesResult.unavailableReasons.invalid_content,
    );
  });

  it("does not render a failed run with no persisted image evidence", () => {
    const { container } = render(<ResultBoundary detail={detail("failed", [])} />);
    expect(container.childElementCount).toBe(0);
    expect(screen.queryByRole("region")).toBeNull();
  });
});

function crawlPage(status: CrawlPageSummary["status"]): CrawlPageSummary {
  return {
    id: "page-1",
    url: "https://example.com/",
    parentUrl: null,
    depth: 0,
    status,
    title: "Example",
    httpStatus: status === "completed" ? 200 : status === "failed" ? 500 : null,
    error: status === "failed" ? "HTTP 500" : null,
    failureCode: status === "failed" ? "WEBSITE_SERVER_ERROR" : null,
    outgoingPages: [],
    updatedAt: "2026-12-21T00:00:05.000Z",
  };
}

function crawlDetail(status: ScrapeDetail["status"], pages: CrawlPageSummary[]): ScrapeDetail {
  return {
    ...detail("completed", []),
    mode: "crawl",
    status,
    metadata: { mode: "crawl", stage: status === "failed" ? "failed" : "completed" },
    pages,
    crawlScope: null,
  };
}

describe("ResultBoundary crawl outcomes", () => {
  it("renders completed and partial failed crawl evidence with real pages", () => {
    const { rerender } = render(
      <ResultBoundary detail={crawlDetail("completed", [crawlPage("skipped")])} />,
    );
    expect(screen.getByRole("tablist", { name: copy.crawlResult.tabs.label })).toBeDefined();
    expect(
      screen.getByRole("application", { name: copy.crawlResult.sitemap.canvasLabel }),
    ).toBeDefined();
    rerender(<ResultBoundary detail={crawlDetail("failed", [crawlPage("failed")])} />);
    expect(screen.getByText(copy.crawlResult.allFailedNotice)).toBeDefined();
    // The only persisted row is the depth-0 seed, so it is both root and failed.
    expect(
      screen.getByRole("button", { name: "Example, Failed, crawl starting page" }),
    ).toBeDefined();
  });

  it("does not render a failed crawl without persisted page evidence", () => {
    const { container } = render(<ResultBoundary detail={crawlDetail("failed", [])} />);
    expect(container.childElementCount).toBe(0);
  });
});
