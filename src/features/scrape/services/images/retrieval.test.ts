import { describe, expect, it, vi } from "vitest";
import { ExtractionError } from "~/lib/errors";
import type { FetchedAsset } from "~/lib/fetch-html";
import {
  fetchImageAsset,
  type ImageAssetFetcher,
  imageStatusError,
  shouldRetryImageFetch,
} from "./retrieval";

const asset = (status: number): FetchedAsset => ({
  finalUrl: "https://example.com/image.png",
  status,
  contentType: "image/png",
  body: Buffer.from("image"),
});

describe("image retrieval", () => {
  it("retries only transient transport failures and server statuses", () => {
    expect(shouldRetryImageFetch(0, 503, null)).toBe(true);
    expect(shouldRetryImageFetch(1, 503, null)).toBe(false);
    expect(shouldRetryImageFetch(0, 404, "ASSET_FETCH_FAILED")).toBe(false);
    expect(shouldRetryImageFetch(0, null, "FETCH_TIMEOUT")).toBe(true);
    expect(shouldRetryImageFetch(0, null, "INVALID_IMAGE")).toBe(false);
  });

  it("retries a transient response and passes the guarded allowUrl policy", async () => {
    const allowUrl = vi.fn(async () => true);
    let attempt = 0;
    const fetcher = vi.fn<ImageAssetFetcher>(async (url, _redirects, options) => {
      if (options?.allowUrl && !(await options.allowUrl(url))) {
        throw new ExtractionError("PRIVATE_URL_BLOCKED");
      }
      attempt += 1;
      return attempt === 1 ? asset(503) : asset(200);
    });
    const signal = new AbortController().signal;
    await expect(
      fetchImageAsset("https://example.com/image.png", { fetcher, allowUrl, signal }),
    ).resolves.toMatchObject({ status: 200 });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(allowUrl).toHaveBeenCalledWith("https://example.com/image.png");
    expect(fetcher.mock.calls[0]?.[2]).toMatchObject({ signal, allowUrl });
  });

  it("does not retry final 4xx responses and maps their status to an error", async () => {
    const fetcher = vi.fn().mockResolvedValue(asset(404));
    await expect(
      fetchImageAsset("https://example.com/missing.png", {
        fetcher,
        allowUrl: async () => true,
      }),
    ).resolves.toMatchObject({ status: 404 });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(imageStatusError(asset(200))).toBeNull();
    expect(imageStatusError(asset(404))).toMatchObject({
      code: "WEBSITE_NOT_FOUND",
      httpStatus: 404,
    });
    expect(imageStatusError(asset(503))).toMatchObject({
      code: "WEBSITE_SERVER_ERROR",
      httpStatus: 503,
    });
  });

  it("stops immediately when redirected or initial URLs are denied", async () => {
    const allowUrl = vi.fn(async () => false);
    const fetcher = vi.fn<ImageAssetFetcher>(async (url, _redirects, options) => {
      if (options?.allowUrl && !(await options.allowUrl(url))) {
        throw new ExtractionError("PRIVATE_URL_BLOCKED");
      }
      return asset(200);
    });
    await expect(
      fetchImageAsset("https://example.com/private.png", { fetcher, allowUrl }),
    ).rejects.toMatchObject({ code: "PRIVATE_URL_BLOCKED" });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(allowUrl).toHaveBeenCalledWith("https://example.com/private.png");
  });
});
