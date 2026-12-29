// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { copy } from "~/config/copy";
import type { ScrapeStatusSnapshot } from "~/features/scrape/types/detail";
import type { ScrapeMode, ScrapeStatus } from "~/features/scrape/types/status";
import { ProgressView } from "./progress-view";

afterEach(cleanup);

function snapshot(
  mode: ScrapeMode,
  status: ScrapeStatus,
  metadata: ScrapeStatusSnapshot["metadata"] = {},
  overrides: Partial<ScrapeStatusSnapshot> = {},
): ScrapeStatusSnapshot {
  return {
    id: "scrape-1",
    sourceUrl: "https://example.com/gallery",
    domain: "example.com",
    title: null,
    mode,
    status,
    metadata: { mode, stage: status, ...metadata },
    createdAt: "2026-12-21T00:00:00.000Z",
    updatedAt: "2026-12-21T00:00:05.000Z",
    artifacts: [],
    images: [],
    pages: [],
    crawlScope: null,
    document: null,
    ...overrides,
  };
}

describe("ProgressView", () => {
  it("renders queued work truthfully with an accessible disclosure and no fake percentage", () => {
    const { container } = render(<ProgressView current={snapshot("html", "queued")} />);
    expect(screen.getByRole("heading", { level: 2, name: copy.progress.heading })).toBeDefined();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(container.textContent).not.toMatch(/\d+%/);

    const summary = screen.getByRole("button", { name: /Waiting for worker/ });
    expect(summary.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector(".progress__summary-icon")).toBeNull();
    expect(summary.querySelectorAll("svg")).toHaveLength(1);
    expect(summary.querySelector(".progress__summary-label")?.textContent).toBe(
      copy.progress.stages.waiting,
    );
    const segments = [...container.querySelectorAll(".progress__segment")];
    expect(segments).toHaveLength(4);
    expect(segments.map((segment) => segment.getAttribute("data-state"))).toEqual([
      "active",
      "pending",
      "pending",
      "pending",
    ]);
    const panel = document.getElementById(summary.getAttribute("aria-controls") ?? "");
    expect(panel?.getAttribute("aria-hidden")).toBeNull();
    expect(screen.getByText(copy.progress.descriptions.waiting)).toBeDefined();
    expect(container.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
    expect(container.querySelector('[aria-current="step"]')?.textContent).toContain(
      copy.progress.stages.waiting,
    );
    expect(container.querySelector('[aria-current="step"] .progress-step__spinner')).not.toBeNull();
    expect(
      container.querySelector('[aria-current="step"] .progress-step__static-active'),
    ).not.toBeNull();
    expect(container.querySelectorAll(".progress-step__icon")).toHaveLength(4);
    expect(
      container
        .querySelector('[aria-current="step"] .progress-step__icon')
        ?.classList.contains("progress-step__spinner"),
    ).toBe(false);
    expect(
      container.querySelectorAll(
        '.progress-step[data-state="pending"] .progress-step__spinner, .progress-step[data-state="pending"] .progress-step__static-active',
      ),
    ).toHaveLength(0);
  });

  it("preserves user-collapsed details across polling updates", () => {
    const { rerender } = render(<ProgressView current={snapshot("html", "capturing")} />);
    const first = screen.getByRole("button", { name: /Capturing page/ });
    const panelId = first.getAttribute("aria-controls") ?? "";
    expect(first.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(first);
    expect(first.getAttribute("aria-expanded")).toBe("false");
    const panel = document.getElementById(panelId);
    expect(panel?.getAttribute("aria-hidden")).toBe("true");
    expect(panel?.hasAttribute("inert")).toBe(true);

    rerender(
      <ProgressView
        current={snapshot("html", "extracting", {
          activity: "Preparing the HTML document and preview",
        })}
      />,
    );
    const updated = screen.getByRole("button", { name: /Extracting HTML and assets/ });
    expect(updated.getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById(panelId)?.getAttribute("aria-hidden")).toBe("true");

    fireEvent.click(updated);
    expect(updated.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(panelId)?.getAttribute("aria-hidden")).toBeNull();
    expect(panel?.hasAttribute("inert")).toBe(false);
    expect(screen.getByText(copy.progress.descriptions.htmlExtracting)).toBeDefined();
  });

  it("shows persisted image counters inside the active stage without a percentage bar", () => {
    const { container } = render(
      <ProgressView
        current={snapshot("images", "extracting", {
          discoveredImages: 3,
          processedImages: 1,
          savedImages: 1,
          failedResources: 1,
          pendingImages: 1,
        })}
      />,
    );
    const counters = container.querySelector("dl[aria-label]");
    expect(counters?.getAttribute("aria-label")).toBe(copy.imagesProgress.label);
    expect(counters?.textContent).toBe(
      `${copy.imagesProgress.discovered}3${copy.imagesProgress.processed}1${copy.imagesProgress.stored}1${copy.imagesProgress.failed}1${copy.imagesProgress.pending}1`,
    );
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByRole("button", { name: /Collecting images/ }).textContent).not.toMatch(
      /\d+%/,
    );
  });

  it("shows crawl discovery, processing, and configured page limit within the active stage", () => {
    const current = snapshot(
      "crawl",
      "capturing",
      { discoveredPages: 4, visitedPages: 2 },
      {
        crawlScope: {
          maxPages: 20,
          maxDepth: 2,
          followSubdomains: false,
          urlRegex: "",
        },
      },
    );
    const { container } = render(<ProgressView current={current} />);
    const counters = container.querySelector("dl[aria-label]");
    expect(counters?.getAttribute("aria-label")).toBe(copy.crawlProgress.label);
    expect(counters?.textContent).toContain(`${copy.crawlProgress.discovered}4`);
    expect(counters?.textContent).toContain(`${copy.crawlProgress.processed}2`);
    expect(counters?.textContent).toContain(`${copy.crawlProgress.pageLimit}20`);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(container.textContent).not.toMatch(/\d+%/);
  });

  it("marks unavailable AI enrichment without completing that stage", () => {
    const { container } = render(
      <ProgressView
        current={snapshot("design", "saving", {
          aiEnrichment: "unavailable",
          activity: "Saving the DESIGN.md document and enrichment status",
        })}
      />,
    );
    const aiStep = [...container.querySelectorAll("li")].find((item) =>
      item.textContent?.includes(copy.progress.stages.aiEnrichment),
    );
    expect(aiStep?.getAttribute("data-state")).toBe("unavailable");
    expect(aiStep?.textContent).toContain(copy.progress.descriptions.designAiUnavailable);
    const activeStep = container.querySelector('li[aria-current="step"]');
    expect(activeStep?.textContent).toContain(copy.progress.stages.saving);
  });
});
