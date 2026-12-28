import type { Page } from "playwright";
import { describe, expect, it } from "vitest";
import { navigateAndSettle } from "./navigation";

describe("navigateAndSettle disconnect diagnostics", () => {
  it("classifies closed browser/page errors as browser-disconnect instead of WEBSITE_BLOCKED", async () => {
    const page = {
      isClosed: () => true,
      goto: async () => {
        throw new Error("Target page, context or browser has been closed");
      },
    } as unknown as Page;

    await expect(navigateAndSettle(page, { url: "https://example.com/" })).rejects.toMatchObject({
      code: "CAPTURE_FAILED",
      failureReason: "browser-disconnect",
    });
  });

  it("keeps ordinary navigation network failures classified as WEBSITE_BLOCKED", async () => {
    const page = {
      isClosed: () => false,
      goto: async () => {
        throw new Error("net::ERR_CONNECTION_REFUSED");
      },
    } as unknown as Page;

    await expect(navigateAndSettle(page, { url: "https://example.com/" })).rejects.toMatchObject({
      code: "WEBSITE_BLOCKED",
      failureReason: "connection-failed",
    });
  });
});
