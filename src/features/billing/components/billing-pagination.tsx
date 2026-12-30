import { ChevronLeft, ChevronRight } from "lucide-react";
import type { BillingPage } from "~/features/billing/pagination";

function buildPaginationItems(
  current: number,
  pageCount: number,
): Array<number | "ellipsis-start" | "ellipsis-end"> {
  if (pageCount <= 5) {
    return Array.from({ length: pageCount }, (_, i) => i + 1);
  }
  const items: Array<number | "ellipsis-start" | "ellipsis-end"> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(pageCount - 1, current + 1);
  if (start > 2) items.push("ellipsis-start");
  for (let i = start; i <= end; i++) items.push(i);
  if (end < pageCount - 1) items.push("ellipsis-end");
  items.push(pageCount);
  return items;
}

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
