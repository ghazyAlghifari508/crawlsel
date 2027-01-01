import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { templatesCopy } from "~/config/copy-templates";
import {
  type TemplateCatalogSearch,
  toTemplateCatalogParams,
} from "~/features/templates/types/catalog-search";
import { buildPaginationItems } from "~/lib/pagination";

/**
 * Bounded link pagination. Each page is a real URL, so browser back/forward and
 * a shared link restore the same page; a page out of range is refused by the
 * route's validated search instead of silently clamped here.
 */
export function TemplateCatalogPagination({
  search,
  pageCount,
}: {
  search: TemplateCatalogSearch;
  pageCount: number;
}) {
  if (pageCount <= 1) return null;
  const items = buildPaginationItems(Math.min(search.page, pageCount), pageCount);
  const hrefFor = (page: number) => toTemplateCatalogParams({ ...search, page });

  return (
    <nav className="templates-pager" aria-label={templatesCopy.pagination.label}>
      {search.page > 1 ? (
        <Link
          to="/templates"
          search={hrefFor(search.page - 1)}
          rel="prev"
          aria-label={templatesCopy.pagination.previous}
          className="templates-pager__arrow"
        >
          <CaretLeftIcon size={14} weight="bold" aria-hidden="true" />
        </Link>
      ) : (
        <span className="templates-pager__arrow" aria-hidden="true">
          <CaretLeftIcon size={14} weight="bold" aria-hidden="true" />
        </span>
      )}

      <ol className="templates-pager__list">
        {items.map((item) =>
          typeof item === "number" ? (
            <li key={item}>
              {item === search.page ? (
                <span className="templates-pager__page" aria-current="page">
                  {item}
                </span>
              ) : (
                <Link
                  to="/templates"
                  search={hrefFor(item)}
                  aria-label={templatesCopy.pagination.page(item)}
                  className="templates-pager__page"
                >
                  {item}
                </Link>
              )}
            </li>
          ) : (
            // At most one gap per side, so the gap side is a stable key.
            <li key={item} className="templates-pager__gap" aria-hidden="true">
              …
            </li>
          ),
        )}
      </ol>

      {search.page < pageCount ? (
        <Link
          to="/templates"
          search={hrefFor(search.page + 1)}
          rel="next"
          aria-label={templatesCopy.pagination.next}
          className="templates-pager__arrow"
        >
          <CaretRightIcon size={14} weight="bold" aria-hidden="true" />
        </Link>
      ) : (
        <span className="templates-pager__arrow" aria-hidden="true">
          <CaretRightIcon size={14} weight="bold" aria-hidden="true" />
        </span>
      )}
    </nav>
  );
}
