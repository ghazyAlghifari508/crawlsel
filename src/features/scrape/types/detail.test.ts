import { describe, expect, it } from "vitest";
import { scrapeImageDetailSchema } from "./detail";

const image = {
  id: "image-id",
  url: "https://example.com/icon.svg",
  pageUrl: "https://example.com/",
  artifactId: null,
  failureCode: "UNSAFE_SVG",
  httpStatus: 200,
  format: null,
  width: null,
  height: null,
  classification: null,
  evidence: { sources: ["img"], alt: null },
  status: "failed",
  error: "Active SVG content is not allowed.",
};

describe("scrape image detail contracts", () => {
  it("keeps existing stored classifications readable", () => {
    for (const classification of ["logo", "icon", "illustration", "photograph", "screenshot"]) {
      expect(scrapeImageDetailSchema.safeParse({ ...image, classification }).success).toBe(true);
    }
  });
});
