import { describe, expect, it } from "vitest";
import {
  templateDraftSchema,
  templateStatusSchema,
  templateUpdateSchema,
} from "~/features/templates/types/admin";
import { parseCatalogQuery } from "~/features/templates/types/catalog";

const catalog = (query: string) => parseCatalogQuery(new URLSearchParams(query));

describe("catalog query contract", () => {
  it("applies bounded defaults", () => {
    expect(catalog("")).toEqual({ page: 1, pageSize: 24 });
    expect(catalog("type=html&category=saas&q=%20lantern%20&page=2&pageSize=48")).toEqual({
      type: "html",
      category: "saas",
      q: "lantern",
      page: 2,
      pageSize: 48,
    });
  });

  it("rejects values that are unknown, unbounded or repeated", () => {
    for (const query of [
      "type=zip",
      "category=games",
      "page=0",
      "page=1001",
      "page=1.5",
      "page=",
      "pageSize=49",
      `q=${"a".repeat(81)}`,
      "type=html&type=design_md",
      "status=draft",
    ]) {
      expect(() => catalog(query), query).toThrow(
        expect.objectContaining({ code: "INVALID_REQUEST" }),
      );
    }
  });
});

describe("admin input contracts", () => {
  const draft = { type: "html", slug: "paper-lantern", name: "Paper Lantern" };

  it("accepts a minimal draft and normalizes tags", () => {
    expect(templateDraftSchema.parse(draft)).toEqual(draft);
    expect(templateDraftSchema.parse({ ...draft, tags: ["Warm", "warm", "reading"] }).tags).toEqual(
      ["warm", "reading"],
    );
  });

  it("never accepts server-controlled fields from a request", () => {
    for (const extra of [
      { status: "published" },
      { publishedAt: "2027-01-01T00:00:00Z" },
      { createdBy: "someone" },
      { isAdmin: true },
      { role: "admin" },
    ]) {
      expect(templateDraftSchema.safeParse({ ...draft, ...extra }).success).toBe(false);
      expect(templateUpdateSchema.safeParse(extra).success).toBe(false);
    }
    expect(templateUpdateSchema.safeParse({ type: "design_md" }).success).toBe(false);
    expect(templateUpdateSchema.safeParse({ sourceScrapeId: "x" }).success).toBe(false);
  });

  it("rejects unsafe slugs, links and license identifiers", () => {
    for (const invalid of [
      { slug: "../admin" },
      { slug: "Has Space" },
      { originalUrl: "javascript:alert(1)" },
      { originalUrl: "https://user:secret@example.test/" },
      { authorUrl: "ftp://example.test/" },
      { licenseId: "MIT <script>" },
      { name: "   " },
      { tags: Array.from({ length: 11 }, (_, index) => `t${index}`) },
    ]) {
      expect(templateDraftSchema.safeParse({ ...draft, ...invalid }).success).toBe(false);
    }
  });

  it("clears optional fields with null and leaves absent ones alone", () => {
    expect(templateUpdateSchema.parse({ licenseId: null })).toEqual({ licenseId: null });
    expect(templateUpdateSchema.parse({})).toEqual({});
    expect(templateUpdateSchema.safeParse({ name: null }).success).toBe(false);
  });

  it("accepts only the lifecycle actions", () => {
    expect(templateStatusSchema.safeParse({ action: "publish" }).success).toBe(true);
    expect(templateStatusSchema.safeParse({ action: "draft" }).success).toBe(false);
  });
});
