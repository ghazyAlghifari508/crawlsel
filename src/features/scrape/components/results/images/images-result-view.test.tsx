// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "~/config/copy";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import type { ScrapeImageDetail } from "~/features/scrape/types/detail";
import { ImageCard } from "./image-card";
import { ImagesResultView, LOAD_MORE_BATCH_SIZE } from "./images-result-view";

function image(index: number, overrides: Partial<ScrapeImageDetail> = {}): ScrapeImageDetail {
  const format = index % 2 === 0 ? "png" : "jpg";
  return {
    id: `image-${index}`,
    url: `https://images.example.com/${index}.${format}`,
    pageUrl: "https://example.com/gallery",
    artifactId: `artifact-${index}`,
    failureCode: null,
    httpStatus: null,
    format,
    width: 320 + index,
    height: 200 + index,
    classification: "logo",
    evidence: { sources: ["img"], alt: `Example image ${index}` },
    status: "completed",
    error: null,
    ...overrides,
  };
}

function detail(
  images: ScrapeImageDetail[],
  outcome: "complete" | "partial" | "empty" = "complete",
): ScrapeDetail {
  return {
    id: "scrape-1",
    sourceUrl: "https://example.com/gallery",
    domain: "example.com",
    title: "Gallery",
    mode: "images",
    status: "completed",
    metadata: { mode: "images", imageOutcome: outcome },
    createdAt: "2026-12-21T00:00:00.000Z",
    updatedAt: "2026-12-21T00:00:00.000Z",
    pages: [],
    crawlScope: null,
    document: null,
    artifacts: images.flatMap((item, index) => {
      if (item.status !== "completed" || !item.artifactId) return [];
      return [
        {
          id: item.artifactId,
          kind: "image" as const,
          contentType: item.format === "png" ? "image/png" : "image/jpeg",
          byteLength: 1024 + index,
          sha256: `${index + 1}`.padStart(64, "0"),
          createdAt: "2026-12-21T00:00:00.000Z",
        },
      ];
    }),
    images,
  };
}

const fetchMock = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
const writeText = vi.fn(async () => undefined);

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: vi.fn(() => "blob:test-image"),
  });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  fetchMock.mockClear();
  writeText.mockClear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("ImagesResultView", () => {
  it("renders actual stored artifacts and only verified metadata", () => {
    const { container } = render(
      <ImagesResultView
        detail={detail([
          image(1),
          image(2, { format: null, width: null, height: null, classification: null }),
        ])}
      />,
    );
    const images = container.querySelectorAll("img");
    expect(images).toHaveLength(2);
    expect(images[0]?.getAttribute("src")).toBe("/api/scrape/scrape-1/artifact/artifact-1");
    expect(images[0]?.getAttribute("loading")).toBe("lazy");
    expect(images[0]?.getAttribute("alt")).toBe("Example image 1");
    expect(container.textContent).toContain("1.jpg");
    expect(container.textContent).toContain("321 × 201 · 1.0 KB");
    expect(container.textContent).toContain("JPG · logo");
    expect(container.textContent).not.toContain("322 × 202");
    expect(images[0]?.getAttribute("width")).toBe("321");
    expect(images[0]?.getAttribute("height")).toBe("201");
    expect(
      screen
        .getAllByRole("link", { name: copy.imagesResult.openOriginal })[0]
        ?.getAttribute("href"),
    ).toBe("https://images.example.com/1.jpg");
  });

  it("shows unavailable metadata only when no verified fields exist", () => {
    render(
      <ImageCard
        image={image(1, { format: null, width: null, height: null, classification: null })}
        src="/api/scrape/scrape-1/artifact/artifact-1"
        byteLength={null}
        copied={false}
        downloading={false}
        onCopy={vi.fn()}
        onDownload={vi.fn()}
      />,
    );
    expect(document.body.textContent).toContain(copy.imagesResult.metadataUnavailable);
  });

  it("hides the external open-original link for data URLs", () => {
    render(
      <ImageCard
        image={image(1, { url: "data:image/png;base64,AAAA" })}
        src="/api/scrape/scrape-1/artifact/artifact-1"
        byteLength={12}
        copied={false}
        downloading={false}
        onCopy={vi.fn()}
        onDownload={vi.fn()}
      />,
    );
    expect(screen.queryByRole("link", { name: copy.imagesResult.openOriginal })).toBeNull();
  });

  it("filters by verified format and classification and resets both filters", () => {
    const { container } = render(
      <ImagesResultView detail={detail([image(1), image(2), image(3)])} />,
    );
    fireEvent.change(screen.getByLabelText(copy.imagesResult.formatFilter), {
      target: { value: "png" },
    });
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(container.textContent).toContain(copy.imagesResult.summaryFiltered(1, 3));
    expect(container.querySelector("img")?.getAttribute("alt")).toBe("Example image 2");
    fireEvent.change(screen.getByLabelText(copy.imagesResult.typeFilter), {
      target: { value: "logo" },
    });
    expect(container.querySelectorAll("img")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: copy.imagesResult.resetFilters }));
    expect(container.querySelectorAll("img")).toHaveLength(3);
    expect((screen.getByLabelText(copy.imagesResult.formatFilter) as HTMLSelectElement).value).toBe(
      "",
    );
    expect((screen.getByLabelText(copy.imagesResult.typeFilter) as HTMLSelectElement).value).toBe(
      "",
    );
  });

  it("explains an empty filter combination and keeps a working reset action", () => {
    render(
      <ImagesResultView
        detail={detail([
          image(1, { format: "png", classification: "logo" }),
          image(2, { format: "jpg", classification: "illustration" }),
        ])}
      />,
    );
    fireEvent.change(screen.getByLabelText(copy.imagesResult.formatFilter), {
      target: { value: "png" },
    });
    fireEvent.change(screen.getByLabelText(copy.imagesResult.typeFilter), {
      target: { value: "illustration" },
    });
    expect(screen.getByText(copy.imagesResult.filterEmpty)).toBeDefined();
    expect(screen.getByText(copy.imagesResult.filterEmptyBody)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: copy.imagesResult.resetFilters }));
    expect(screen.getByText(copy.imagesResult.summaryAvailable(2))).toBeDefined();
  });

  it("loads exactly one batch of twelve at a time using real result data", () => {
    const { container } = render(
      <ImagesResultView detail={detail(Array.from({ length: 25 }, (_, i) => image(i + 1)))} />,
    );
    expect(container.querySelectorAll("img")).toHaveLength(LOAD_MORE_BATCH_SIZE);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("12");
    expect(screen.getByRole("progressbar").getAttribute("aria-valuemax")).toBe("25");
    fireEvent.click(screen.getByRole("button", { name: copy.imagesResult.loadMore(12) }));
    expect(container.querySelectorAll("img")).toHaveLength(24);
    fireEvent.click(screen.getByRole("button", { name: copy.imagesResult.loadMore(1) }));
    expect(container.querySelectorAll("img")).toHaveLength(25);
    expect(screen.queryByRole("button", { name: /Load .* more image/ })).toBeNull();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("25");
  });

  it("copies the original URL and downloads through the authorized artifact boundary", async () => {
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<ImagesResultView detail={detail([image(1)])} />);
    fireEvent.click(screen.getByRole("button", { name: copy.imagesResult.copyUrl }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("https://images.example.com/1.jpg"));
    expect(await screen.findByRole("button", { name: copy.imagesResult.copiedUrl })).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: copy.imagesResult.download }));
    await waitFor(() => expect(anchorClick).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith("/api/scrape/scrape-1/artifact/artifact-1?download=1", {
      headers: { Accept: "image/*" },
    });
  });

  it("shows truthful empty and partial states without fabricating thumbnails", () => {
    const { container, rerender } = render(<ImagesResultView detail={detail([], "empty")} />);
    expect(container.textContent).toContain(copy.imagesResult.emptyTitle);
    expect(container.querySelector("img")).toBeNull();

    rerender(
      <ImagesResultView
        detail={detail(
          [
            image(1),
            image(2, {
              artifactId: null,
              format: "png",
              width: null,
              height: null,
              classification: null,
              status: "failed",
              failureCode: "INVALID_IMAGE",
              error: "Image content is invalid.",
            }),
          ],
          "partial",
        )}
      />,
    );
    expect(container.textContent).toContain(copy.imagesResult.summaryAvailable(1));
    expect(container.querySelectorAll("img")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: copy.imagesResult.unavailableCount(1) }));
    expect(
      screen.getByRole("link", { name: `${copy.imagesResult.openOriginal}: 2.png` }),
    ).toBeDefined();
  });

  it("explains unavailable images without exposing URL parameters or unsafe links", () => {
    const failed = { artifactId: null, status: "failed" as const };
    render(
      <ImagesResultView
        detail={{
          ...detail(
            [
              image(1),
              image(2, {
                ...failed,
                url: "https://cdn.example.com/hero.jpg?signature=secret-token",
                failureCode: "WEBSITE_ACCESS_DENIED",
              }),
              image(3, {
                ...failed,
                url: "https://cdn.example.com/diagram.svg",
                failureCode: "UNSAFE_SVG",
              }),
            ],
            "partial",
          ),
          metadata: { mode: "images", imageOutcome: "partial", limitedImages: 4 },
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: copy.imagesResult.unavailableCount(6) }));
    const text = document.body.textContent ?? "";
    expect(text).toContain(copy.imagesResult.unavailableBody(2, true));
    expect(text).toContain(copy.imagesResult.limitedNote(4));
    expect(text).toContain(copy.imagesResult.unavailableReasons.access_restricted);
    expect(text).toContain(copy.imagesResult.unavailableReasons.security_rejected);
    expect(text).not.toContain("secret-token");
    expect(document.querySelector('a[href="https://cdn.example.com/diagram.svg"]')).toBeNull();
  });

  it("shows no availability note for a complete result and one card per stored asset", () => {
    const { container } = render(
      <ImagesResultView
        detail={detail([
          image(1, { classification: null }),
          image(2, { artifactId: "artifact-1", format: "jpg", classification: "icon" }),
        ])}
      />,
    );
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(screen.getByText(copy.imagesResult.summaryAvailable(1))).toBeDefined();
    expect(container.textContent).toContain("JPG · icon");
    expect(container.textContent).not.toContain("unavailable");
  });

  it("offers stored ICO files in the format filter", () => {
    render(<ImagesResultView detail={detail([image(1), image(2, { format: "ico" })])} />);
    fireEvent.change(screen.getByLabelText(copy.imagesResult.formatFilter), {
      target: { value: "ico" },
    });
    expect(screen.getByText(copy.imagesResult.summaryFiltered(1, 2))).toBeDefined();
  });

  it("leaves a failed job without image evidence to the shared error card", () => {
    const { container } = render(<ImagesResultView detail={{ ...detail([]), status: "failed" }} />);
    expect(container.textContent).toBe("");
  });

  it("reports clipboard and artifact download failures honestly", async () => {
    writeText.mockRejectedValueOnce(new Error("denied"));
    const { rerender } = render(<ImagesResultView detail={detail([image(1)])} />);
    fireEvent.click(screen.getByRole("button", { name: copy.imagesResult.copyUrl }));
    expect((await screen.findByRole("alert")).textContent).toBe(copy.imagesResult.copyFailed);

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ code: "UNAUTHENTICATED", error: "Authentication required" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );
    rerender(<ImagesResultView detail={detail([image(1)])} />);
    fireEvent.click(screen.getByRole("button", { name: copy.imagesResult.download }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      copy.imagesResult.downloadUnauthenticated,
    );
  });

  it("keeps layout stable through thumbnail loading, decode errors, and retry", async () => {
    const { container } = render(<ImagesResultView detail={detail([image(1)])} />);
    const img = container.querySelector("img");
    const preview = container.querySelector(".image-card__preview");
    if (!img) throw new Error("Expected the stored image element to render.");
    expect(preview?.getAttribute("aria-busy")).toBe("true");
    expect(container.textContent).toContain(copy.imagesResult.loadingImage);
    fireEvent.load(img);
    expect(preview?.getAttribute("aria-busy")).toBeNull();
    expect(container.textContent).not.toContain(copy.imagesResult.loadingImage);
    fireEvent.error(img);
    expect(await screen.findByText(copy.imagesResult.previewDecodeFailed)).toBeDefined();
    expect(screen.getByRole("button", { name: copy.imagesResult.download })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: copy.imagesResult.retryPreview }));
    expect(container.querySelector(".image-card__preview")?.getAttribute("aria-busy")).toBe("true");
  });

  it("treats vector assets as scalable and marks transparency-capable formats", () => {
    const { container } = render(
      <ImagesResultView
        detail={detail([
          image(1, { format: "svg", classification: "logo" }),
          image(2, { format: "png", classification: "icon" }),
        ])}
      />,
    );
    expect(container.querySelector(".image-card__image--vector")).not.toBeNull();
    expect(container.querySelectorAll(".image-card__preview--transparent")).toHaveLength(2);
  });

  it("does not eagerly fetch artifact bytes when cards render", () => {
    const { container } = render(<ImagesResultView detail={detail([image(1)])} />);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "/api/scrape/scrape-1/artifact/artifact-1",
    );
  });
});
