import type { CatalogQuery } from "~/features/templates/types/catalog";
import {
  TEMPLATE_CATEGORIES,
  TEMPLATE_TYPES,
  type TemplateCategory,
  type TemplateType,
} from "~/features/templates/types/template";

/**
 * `?type=`, `?category=`, `?q=` and `?page=` are the catalog's whole public
 * state. The URL stays canonical: defaults are omitted and invalid values are
 * dropped before the query reaches the database.
 */

/** The first type is the default view, so `?type=design_md` is never canonical. */
export const DEFAULT_TEMPLATE_TYPE: TemplateType = "design_md";

/** Bounded page size from the TPL-01 catalog contract. */
export const TEMPLATE_CATALOG_PAGE_SIZE = 24;

const MAX_PAGE = 1_000;
const MAX_QUERY_CHARS = 80;
const KNOWN_PARAMS = ["type", "category", "q", "page"] as const;

/** Resolved catalog state; `type` and `page` always have a value. */
export interface TemplateCatalogSearch {
  type: TemplateType;
  category?: TemplateCategory;
  q?: string;
  page: number;
}

/** URL form of the same state; TanStack's search props use optional keys. */
export type TemplateCatalogSearchParams = {
  type?: TemplateType;
  category?: TemplateCategory;
  q?: string;
  page?: number;
};

export function isTemplateType(value: unknown): value is TemplateType {
  return typeof value === "string" && (TEMPLATE_TYPES as readonly string[]).includes(value);
}

export function isTemplateCategory(value: unknown): value is TemplateCategory {
  return typeof value === "string" && (TEMPLATE_CATEGORIES as readonly string[]).includes(value);
}

/**
 * Validates untrusted catalog state (URL params or a server payload) into the
 * canonical shape. Unknown or malformed values fall back to defaults instead of
 * failing the route, and text is bounded before it reaches the database.
 */
export function parseTemplateCatalogSearch(raw: unknown): TemplateCatalogSearch {
  const read = (key: string) =>
    typeof raw === "object" && raw !== null ? Reflect.get(raw, key) : undefined;

  const typeValue = read("type");
  const categoryValue = read("category");
  const qValue = read("q");
  const pageValue = read("page");
  const pageCandidate =
    typeof pageValue === "number"
      ? pageValue
      : typeof pageValue === "string"
        ? Number(pageValue)
        : Number.NaN;
  const q = typeof qValue === "string" ? qValue.trim().slice(0, MAX_QUERY_CHARS) : "";
  const pageIsSafe =
    Number.isSafeInteger(pageCandidate) && pageCandidate >= 1 && pageCandidate <= MAX_PAGE;

  return {
    type: isTemplateType(typeValue) ? typeValue : DEFAULT_TEMPLATE_TYPE,
    ...(isTemplateCategory(categoryValue) ? { category: categoryValue } : {}),
    ...(q ? { q } : {}),
    page: pageIsSafe ? pageCandidate : 1,
  };
}

/** Drops defaults so links and the address bar stay short. */
export function toTemplateCatalogParams(
  search: TemplateCatalogSearch,
): TemplateCatalogSearchParams {
  return {
    ...(search.type === DEFAULT_TEMPLATE_TYPE ? {} : { type: search.type }),
    ...(search.category ? { category: search.category } : {}),
    ...(search.q ? { q: search.q } : {}),
    ...(search.page > 1 ? { page: search.page } : {}),
  };
}

/** The catalog query the service validates and runs. */
export function toTemplateCatalogQuery(search: TemplateCatalogSearch): CatalogQuery {
  return {
    type: search.type,
    ...(search.category ? { category: search.category } : {}),
    ...(search.q ? { q: search.q } : {}),
    page: search.page,
    pageSize: TEMPLATE_CATALOG_PAGE_SIZE,
  };
}

/**
 * True when a known parameter is present in a non-canonical form: an invalid
 * value, an explicit default, or padding around the query. Unknown parameters
 * are left alone, so a stray tracking value never forces a redirect.
 */
export function needsTemplateCatalogCanonicalization(raw: unknown): boolean {
  if (typeof raw !== "object" || raw === null) return false;
  const params = toTemplateCatalogParams(parseTemplateCatalogSearch(raw));
  return KNOWN_PARAMS.some((key) => {
    if (!Reflect.has(raw, key)) return false;
    const canonical = params[key];
    // Present but dropped: an invalid value, a default or an empty string.
    if (canonical === undefined) return true;
    return String(Reflect.get(raw, key)) !== String(canonical);
  });
}
