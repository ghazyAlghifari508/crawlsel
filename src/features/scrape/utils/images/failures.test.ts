import { describe, expect, it } from "vitest";
import { classifyImageFailureCode, classifyImageFailures, hostnameFromUrl } from "./failures";

describe("image failure classification", () => {
  it("uses structured codes and statuses rather than raw messages", () => {
    expect(classifyImageFailureCode("ASSET_FETCH_FAILED", 404)).toBe("connection_failed");
    expect(classifyImageFailureCode("WEBSITE_ACCESS_DENIED", null)).toBe("access_restricted");
    expect(classifyImageFailureCode("FETCH_TIMEOUT", null)).toBe("connection_failed");
    expect(classifyImageFailureCode("UNSUPPORTED_FORMAT", 200)).toBe("format_unsupported");
    expect(classifyImageFailureCode("INVALID_IMAGE", 200)).toBe("invalid_content");
    expect(classifyImageFailureCode("IMAGE_TOO_LARGE", 200)).toBe("too_large");
    expect(classifyImageFailureCode("PRIVATE_URL_BLOCKED", null)).toBe("security_rejected");
    expect(classifyImageFailureCode("SCRAPE_STORAGE_QUOTA", null)).toBe("storage_failed");
    expect(hostnameFromUrl("https://images.example.com/a.png")).toBe("images.example.com");
    expect(hostnameFromUrl("not a URL")).toBeNull();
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
