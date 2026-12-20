import { describe, expect, it } from "vitest";
import { classifyCrawlFailures } from "./classify";

describe("classifyCrawlFailures", () => {
  it("returns a typed no-content code when no page produced evidence", () => {
    expect(classifyCrawlFailures([])).toEqual({
      code: "NO_ANALYZABLE_CONTENT",
      failedCount: 0,
    });
  });

  it("prioritizes the dominant HTTP status with its numeric evidence", () => {
    expect(
      classifyCrawlFailures([
        { code: "WEBSITE_NOT_FOUND", httpStatus: 404 },
        { code: "WEBSITE_SERVER_ERROR", httpStatus: 500 },
        { code: "WEBSITE_NOT_FOUND", httpStatus: 404 },
      ]),
    ).toEqual({ code: "WEBSITE_NOT_FOUND", httpStatus: 404, failedCount: 3 });
  });

  it("falls back to the most frequent typed failure code", () => {
    expect(
      classifyCrawlFailures([
        { code: "WEBSITE_ACCESS_DENIED", httpStatus: null },
        { code: "WEBSITE_ACCESS_DENIED", httpStatus: null },
        { code: "WEBSITE_BLOCKED", httpStatus: null },
      ]),
    ).toEqual({ code: "WEBSITE_ACCESS_DENIED", failedCount: 3 });
  });
});
