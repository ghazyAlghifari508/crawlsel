import { describe, expect, it } from "vitest";
import {
  classifyImageFailureCode,
  classifyImageFailures,
  groupImageFailures,
  hostnameFromUrl,
} from "./failures";

describe("image failure classification", () => {
  it("uses structured codes and statuses rather than raw messages", () => {
    expect(classifyImageFailureCode("ASSET_FETCH_FAILED", 404)).toBe("connection_failed");
    expect(classifyImageFailureCode("WEBSITE_ACCESS_DENIED", null)).toBe("access_restricted");
    expect(classifyImageFailureCode("INVALID_IMAGE", null)).toBe("format_unsupported");
    expect(classifyImageFailureCode("PRIVATE_URL_BLOCKED", null)).toBe("security_rejected");
    expect(classifyImageFailureCode("SCRAPE_STORAGE_QUOTA", null)).toBe("storage_failed");
    expect(hostnameFromUrl("https://images.example.com/a.png")).toBe("images.example.com");
    expect(hostnameFromUrl("not a URL")).toBeNull();
  });

  it("groups failures without losing individual evidence", () => {
    const groups = groupImageFailures([
      {
        id: "1",
        url: "https://a.example/404.png",
        format: "png",
        failureCode: "ASSET_FETCH_FAILED",
        httpStatus: 404,
      },
      {
        id: "2",
        url: "https://b.example/bad.png",
        format: null,
        failureCode: "INVALID_IMAGE",
        httpStatus: null,
      },
      {
        id: "3",
        url: "https://a.example/503.png",
        format: "png",
        failureCode: "ASSET_FETCH_FAILED",
        httpStatus: 503,
      },
    ]);
    expect(groups.map((group) => ({ category: group.categoryKey, count: group.count }))).toEqual([
      { category: "connection_failed", count: 2 },
      { category: "format_unsupported", count: 1 },
    ]);
  });

  it("classifies all-failed jobs from shared evidence", () => {
    expect(
      classifyImageFailures([
        { code: "ASSET_FETCH_FAILED", httpStatus: 404 },
        { code: "ASSET_FETCH_FAILED", httpStatus: 404 },
      ]),
    ).toEqual({ code: "ASSET_FETCH_FAILED", httpStatus: 404, failedCount: 2 });
    expect(
      classifyImageFailures([
        { code: "ASSET_FETCH_FAILED", httpStatus: 404 },
        { code: "INVALID_IMAGE", httpStatus: null },
      ]),
    ).toEqual({ code: "ASSET_FETCH_FAILED", failedCount: 2 });
  });
});
