// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { copy } from "~/config/copy";
import type { ScrapeStatusSnapshot } from "~/features/scrape/types/detail";
import { ProgressView } from "./progress-view";

afterEach(cleanup);

function snapshot(
  metadata: ScrapeStatusSnapshot["metadata"],
  status: ScrapeStatusSnapshot["status"] = "extracting",
): ScrapeStatusSnapshot {
  return {
    id: "scrape-1",
    sourceUrl: "https://example.com/gallery",
    domain: "example.com",
    title: null,
    mode: "images",
    status,
    metadata: { mode: "images", stageStartedAt: "2026-12-21T00:00:00.000Z", ...metadata },
    createdAt: "2026-12-21T00:00:00.000Z",
    updatedAt: "2026-12-21T00:00:05.000Z",
    artifacts: [],
    images: [],
    pages: [],
    crawlScope: null,
    document: null,
  };
}

describe("ProgressView image counters", () => {
  it("uses persisted counters and leaves interrupted rows pending", () => {
    const { container } = render(
      <ProgressView
        current={snapshot({
          discoveredImages: 3,
          processedImages: 1,
          savedImages: 1,
          failedResources: 1,
          pendingImages: 1,
        })}
        now={Date.parse("2026-12-21T00:00:02.000Z")}
      />,
    );
    const counters = container.querySelector("dl[aria-label]");
    expect(counters?.getAttribute("aria-label")).toBe(copy.imagesProgress.label);
    expect(counters?.textContent).toBe(
      `${copy.imagesProgress.discovered}3${copy.imagesProgress.processed}1${copy.imagesProgress.stored}1${copy.imagesProgress.failed}1${copy.imagesProgress.pending}1`,
    );
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("55");
  });

  it("renders real crawl page counters including pending pages", () => {
    const current: ScrapeStatusSnapshot = {
      ...snapshot(
        {
          discoveredPages: 4,
          visitedPages: 2,
          completedPages: 1,
          skippedPages: 1,
          failedResources: 0,
        },
        "capturing",
      ),
      mode: "crawl",
      pages: [
        {
          id: "p1",
          url: "https://example.test/",
          parentUrl: null,
          depth: 0,
          status: "completed",
          title: "Home",
          httpStatus: 200,
          error: null,
          failureCode: null,
          outgoingPages: [],
          updatedAt: "2026-12-21T00:00:00.000Z",
        },
        {
          id: "p2",
          url: "https://example.test/skipped",
          parentUrl: "https://example.test/",
          depth: 1,
          status: "skipped",
          title: null,
          httpStatus: null,
          error: "Disallowed by robots.txt.",
          failureCode: "WEBSITE_ACCESS_DENIED",
          outgoingPages: [],
          updatedAt: "2026-12-21T00:00:00.000Z",
        },
        {
          id: "p3",
          url: "https://example.test/one",
          parentUrl: "https://example.test/",
          depth: 1,
          status: "queued",
          title: null,
          httpStatus: null,
          error: null,
          failureCode: null,
          outgoingPages: [],
          updatedAt: "2026-12-21T00:00:00.000Z",
        },
        {
          id: "p4",
          url: "https://example.test/two",
          parentUrl: "https://example.test/",
          depth: 1,
          status: "queued",
          title: null,
          httpStatus: null,
          error: null,
          failureCode: null,
          outgoingPages: [],
          updatedAt: "2026-12-21T00:00:00.000Z",
        },
      ],
    };
    const { container } = render(
      <ProgressView current={current} now={Date.parse("2026-12-21T00:00:02.000Z")} />,
    );
    const counters = container.querySelector("dl[aria-label]");
    expect(counters?.getAttribute("aria-label")).toBe(copy.crawlProgress.label);
    expect(counters?.textContent).toContain(`${copy.crawlProgress.discovered}4`);
    expect(counters?.textContent).toContain(`${copy.crawlProgress.visited}2`);
    expect(counters?.textContent).toContain(`${copy.crawlProgress.pending}2`);
    expect(counters?.textContent).toContain(`${copy.crawlProgress.completed}1`);
    expect(counters?.textContent).toContain(`${copy.crawlProgress.skipped}1`);
  });

  it("omits image counters for another mode and hides progress after failure", () => {
    const { container, rerender } = render(
      <ProgressView
        current={{ ...snapshot({}), mode: "html" }}
        now={Date.parse("2026-12-21T00:00:02.000Z")}
      />,
    );
    expect(container.querySelector("dl")).toBeNull();
    rerender(
      <ProgressView
        current={snapshot({ discoveredImages: 2, failedResources: 2 }, "failed")}
        now={Date.parse("2026-12-21T00:00:02.000Z")}
      />,
    );
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(container.querySelector("dl")?.textContent).toContain("2");
  });
});
