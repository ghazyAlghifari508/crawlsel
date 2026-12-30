import type { BillingPage } from "~/features/billing/pagination";

export function BillingPagination({
  page,
  pending,
  onPageChange,
  label,
}: {
  page: BillingPage<unknown>;
  pending: boolean;
  onPageChange: (page: number) => void;
  label: string;
}) {
  const start = page.total ? (page.page - 1) * page.pageSize + 1 : 0;
  const end = start ? start + page.items.length - 1 : 0;
  const first = Math.max(1, Math.min(page.page - 1, page.pageCount - 2));
  const visiblePages = Array.from(
    { length: Math.min(3, page.pageCount) },
    (_, index) => first + index,
  );
  return (
    <nav className="billing-pagination" aria-label={label} aria-busy={pending}>
      <span role="status">
        {start.toLocaleString("en-US")}–{end.toLocaleString("en-US")} of{" "}
        {page.total.toLocaleString("en-US")}
        {pending ? " · Loading…" : ""}
      </span>
      <div className="billing-pagination__controls">
        <button
          type="button"
          className="button-secondary button--small"
          disabled={pending || page.page <= 1}
          onClick={() => onPageChange(page.page - 1)}
        >
          Previous
        </button>
        {visiblePages.map((number) => (
          <button
            type="button"
            className={
              number === page.page ? "button-secondary button--small" : "button-ghost button--small"
            }
            key={number}
            aria-label={`Page ${number}`}
            aria-current={number === page.page ? "page" : undefined}
            disabled={pending || number === page.page}
            onClick={() => onPageChange(number)}
          >
            {number}
          </button>
        ))}
        <button
          type="button"
          className="button-secondary button--small"
          disabled={pending || page.page >= page.pageCount}
          onClick={() => onPageChange(page.page + 1)}
        >
          Next
        </button>
      </div>
    </nav>
  );
}
