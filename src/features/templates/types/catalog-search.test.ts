import { describe, expect, it } from "vitest";
import { parseCatalogQueryObject } from "~/features/templates/types/catalog";
import {
  DEFAULT_TEMPLATE_TYPE,
  needsTemplateCatalogCanonicalization,
  parseTemplateCatalogSearch,
  TEMPLATE_CATALOG_PAGE_SIZE,
  toTemplateCatalogParams,
  toTemplateCatalogQuery,
} from "~/features/templates/types/catalog-search";

describe("template catalog search", () => {
  it("defaults to the DESIGN.md view without touching the URL", () => {
    const search = parseTemplateCatalogSearch({});

    expect(search).toEqual({ type: DEFAULT_TEMPLATE_TYPE, page: 1 });
    expect(toTemplateCatalogParams(search)).toEqual({});
    expect(needsTemplateCatalogCanonicalization({})).toBe(false);
  });

  it("accepts the router's JSON-parsed values and trims the query", () => {
    expect(
      parseTemplateCatalogSearch({
        type: "html",
        category: "agency",
        q: "  studio  ",
        page: 3,
      }),
    ).toEqual({ type: "html", category: "agency", q: "studio", page: 3 });

    // A raw address bar value arrives as a string for the same parameter.
    expect(parseTemplateCatalogSearch({ page: "2" }).page).toBe(2);
  });

  it("drops every invalid value instead of failing the route", () => {
    const search = parseTemplateCatalogSearch({
      type: "video",
      category: "newspaper",
      q: 42,
      page: "many",
    });

    expect(search).toEqual({ type: DEFAULT_TEMPLATE_TYPE, page: 1 });
    expect(parseTemplateCatalogSearch({ page: 0 }).page).toBe(1);
    expect(parseTemplateCatalogSearch({ page: 1_001 }).page).toBe(1);
    expect(parseTemplateCatalogSearch({ page: 1.5 }).page).toBe(1);
    expect(parseTemplateCatalogSearch(null)).toEqual({ type: DEFAULT_TEMPLATE_TYPE, page: 1 });

    const long = "x".repeat(120);
    expect(parseTemplateCatalogSearch({ q: long }).q).toHaveLength(80);
  });

  it("keeps the URL canonical while preserving real filters", () => {
    const filtered = parseTemplateCatalogSearch({ type: "html", category: "saas", q: "docs" });
    expect(toTemplateCatalogParams(filtered)).toEqual({
      type: "html",
      category: "saas",
      q: "docs",
    });

    expect(needsTemplateCatalogCanonicalization({ type: "html" })).toBe(false);
    expect(needsTemplateCatalogCanonicalization({ page: 2 })).toBe(false);
    expect(needsTemplateCatalogCanonicalization({ q: "studio" })).toBe(false);
    // An explicit default, an invalid value and padded text are rewritten.
    expect(needsTemplateCatalogCanonicalization({ type: "design_md" })).toBe(true);
    expect(needsTemplateCatalogCanonicalization({ page: 1 })).toBe(true);
    expect(needsTemplateCatalogCanonicalization({ category: "newspaper" })).toBe(true);
    expect(needsTemplateCatalogCanonicalization({ q: " studio" })).toBe(true);
    // Parameters the catalog does not own are left in place.
    expect(needsTemplateCatalogCanonicalization({ utm_source: "newsletter" })).toBe(false);
  });

  it("produces a query the catalog service accepts, for any search input", () => {
    const garbage = { type: "video", category: "", q: 7, page: "-4" };
    const query = toTemplateCatalogQuery(parseTemplateCatalogSearch(garbage));

    expect(query).toEqual({
      type: DEFAULT_TEMPLATE_TYPE,
      page: 1,
      pageSize: TEMPLATE_CATALOG_PAGE_SIZE,
    });
    expect(parseCatalogQueryObject(query)).toEqual(query);

    const filtered = toTemplateCatalogQuery(
      parseTemplateCatalogSearch({ type: "html", category: "editorial", q: "journal", page: 2 }),
    );
    expect(parseCatalogQueryObject(filtered)).toEqual(filtered);
  });
});
