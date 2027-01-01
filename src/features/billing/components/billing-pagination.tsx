import { ChevronLeft, ChevronRight } from "lucide-react";
import type { BillingPage } from "~/features/billing/pagination";
import { buildPaginationItems } from "~/lib/pagination";

export function BillingPagination({
  page,
  pending,
  onPageChange,
  label,
  singularLabel = "item",
  pluralLabel = "items",
}: {
  page: BillingPage<unknown>;
  pending: boolean;
  onPageChange: (page: number) => void;
  label: string;
  singularLabel?: string;
  pluralLabel?: string;
}) {
  if (page.total === 0) return null;
  const start = (page.page - 1) * page.pageSize + 1;
  const end = Math.min(page.total, start + page.items.length - 1);
  const safePageCount = Math.max(1, page.pageCount);
  const visibleItems = buildPaginationItems(page.page, safePageCount);
  const unit = page.total === 1 ? singularLabel : pluralLabel;

  return (
    <nav className="billing-pager" aria-label={label} aria-busy={pending}>
      <p className="billing-pager__summary" role="status">
        {start.toLocaleString("en-US")}–{end.toLocaleString("en-US")} of{" "}
        {page.total.toLocaleString("en-US")} {unit}
        {pending ? " · Loading…" : ""}
      </p>
      <div className="billing-pager__controls">
        <button
          type="button"
          className="billing-pager__btn"
          aria-label="Previous page"
          disabled={pending || page.page <= 1}
          onClick={() => onPageChange(page.page - 1)}
        >
          <ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
        {visibleItems.map((item) =>
          typeof item === "number" ? (
            <button
              key={item}
              type="button"
              className={
                item === page.page
                  ? "billing-pager__btn billing-pager__btn--active"
                  : "billing-pager__btn"
              }
              aria-label={`Page ${item}`}
              aria-current={item === page.page ? "page" : undefined}
              disabled={pending || item === page.page}
              onClick={() => onPageChange(item)}
            >
              {item}
            </button>
          ) : (
            <span key={item} className="billing-pager__ellipsis" aria-hidden="true">
              …
            </span>
          ),
        )}
        <button
          type="button"
          className="billing-pager__btn"
          aria-label="Next page"
          disabled={pending || page.page >= safePageCount}
          onClick={() => onPageChange(page.page + 1)}
        >
          <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
