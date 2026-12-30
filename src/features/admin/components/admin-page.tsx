import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { Notice } from "~/features/scrape/components/shared/notice";

export function AdminPage({ children }: { children: ReactNode }) {
  return <div className="admin-page">{children}</div>;
}

export function AdminPageHeader({
  title,
  meta,
  actions,
}: {
  title: string;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="admin-page-header">
      <div className="admin-page-header__copy">
        <h1 className="admin-page-header__title">{title}</h1>
        {meta ? <p className="admin-page-header__meta">{meta}</p> : null}
      </div>
      {actions ? <div className="admin-page-header__actions">{actions}</div> : null}
    </header>
  );
}

export function AdminFilterToolbar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <search className="admin-toolbar" aria-label={label}>
      {children}
    </search>
  );
}

export function AdminTableSurface({ children }: { children: ReactNode }) {
  return (
    <div className="admin-table-surface">
      <div className="admin-table-scroll">{children}</div>
    </div>
  );
}

export function AdminEmptyState({
  variant = "table",
  media,
  title,
  description,
  action,
}: {
  variant?: "table" | "compact";
  media?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className={`admin-empty admin-empty--${variant}`}>
      {media ? (
        <div className="admin-empty__media" aria-hidden="true">
          {media}
        </div>
      ) : null}
      <p className="admin-empty__title">{title}</p>
      {description ? <p className="admin-empty__description">{description}</p> : null}
      {action ? <div className="admin-empty__actions">{action}</div> : null}
    </div>
  );
}

export function AdminErrorState({
  title = "Unable to load records",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="admin-error">
      <Notice tone="error" title={title}>
        {message}
      </Notice>
      {onRetry ? (
        <button type="button" className="button-secondary button--small" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}

const SKELETON_ROW_KEYS = ["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8", "r9", "r10"] as const;
const SKELETON_COL_KEYS = ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8", "c9", "c10"] as const;

export function AdminTableSkeleton({ columns, rows = 5 }: { columns: number; rows?: number }) {
  const rowKeys = SKELETON_ROW_KEYS.slice(0, Math.min(rows, SKELETON_ROW_KEYS.length));
  const colKeys = SKELETON_COL_KEYS.slice(0, Math.min(columns, SKELETON_COL_KEYS.length));
  return (
    <tbody aria-hidden="true">
      {rowKeys.map((rowKey) => (
        <tr key={rowKey} className="admin-skeleton-row">
          {colKeys.map((colKey) => (
            <td key={`${rowKey}-${colKey}`}>
              <span className="admin-skeleton-bar" />
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  );
}

/** Compact original receipt SVG illustration for the first-time empty Payments table. */
export function ReceiptEmptyIllustration() {
  return (
    <svg
      width="64"
      height="64"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="admin-receipt-illustration"
    >
      <path
        d="M16 10a4 4 0 0 1 4-4h24a4 4 0 0 1 4 4v44l-5.5-4L37 54l-5-4-5 4-5.5-4L16 54V10Z"
        fill="var(--color-bg)"
        stroke="var(--color-border)"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <rect x="23" y="16" width="12" height="3" rx="1.5" fill="var(--color-accent)" />
      <rect x="23" y="25" width="18" height="2.5" rx="1.25" fill="var(--color-border-strong)" />
      <rect x="23" y="32" width="14" height="2.5" rx="1.25" fill="var(--color-border-strong)" />
      <rect x="23" y="39" width="10" height="2.5" rx="1.25" fill="var(--color-border-strong)" />
    </svg>
  );
}

export function buildPaginationItems(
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

export function AdminPagination({
  page,
  pageSize,
  total,
  pageCount,
  itemLabel,
  pending = false,
  onPageChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
  itemLabel: string;
  pending?: boolean;
  onPageChange: (page: number) => void;
}) {
  if (total === 0) return null;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(total, start + pageSize - 1);
  const safePageCount = Math.max(1, pageCount);
  const items = buildPaginationItems(page, safePageCount);

  return (
    <nav className="admin-pagination" aria-label={`${itemLabel} pagination`} aria-busy={pending}>
      <p className="admin-pagination__summary" role="status">
        {start.toLocaleString("en-US")}–{end.toLocaleString("en-US")} of{" "}
        {total.toLocaleString("en-US")} {itemLabel}
        {pending ? " · Loading…" : ""}
      </p>
      <div className="admin-pagination__controls">
        <button
          type="button"
          className="admin-page-btn"
          aria-label="Previous page"
          disabled={pending || page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
        {items.map((item) =>
          typeof item === "number" ? (
            <button
              key={item}
              type="button"
              className={item === page ? "admin-page-btn admin-page-btn--active" : "admin-page-btn"}
              aria-label={`Page ${item}`}
              aria-current={item === page ? "page" : undefined}
              disabled={pending || item === page}
              onClick={() => onPageChange(item)}
            >
              {item}
            </button>
          ) : (
            <span key={item} className="admin-pagination__ellipsis" aria-hidden="true">
              …
            </span>
          ),
        )}
        <button
          type="button"
          className="admin-page-btn"
          aria-label="Next page"
          disabled={pending || page >= safePageCount}
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}

/** Accessible modal dialog with Escape handling, outside click dismissal, and focus restoration. */
export function AdminDialog({
  open,
  title,
  description,
  busy = false,
  wide = false,
  onClose,
  children,
  footer,
}: {
  open: boolean;
  title: string;
  description?: string;
  busy?: boolean;
  wide?: boolean;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeBtnRef.current?.focus();
    return () => {
      previousFocusRef.current?.focus();
      previousFocusRef.current = null;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    function handlePointerDown(event: PointerEvent) {
      if (busy) return;
      if (event.target instanceof Node && !dialogRef.current?.contains(event.target)) {
        onClose();
      }
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  return (
    <div className="dialog-backdrop">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        className={wide ? "dialog admin-dialog admin-dialog--wide" : "dialog admin-dialog"}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !busy) {
            event.preventDefault();
            onClose();
          }
        }}
      >
        <div className="admin-dialog__head">
          <div>
            <h2 id={titleId} className="dialog__title">
              {title}
            </h2>
            {description ? (
              <p id={descId} className="dialog__body">
                {description}
              </p>
            ) : null}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="admin-dialog__close"
            aria-label="Close dialog"
            disabled={busy}
            onClick={onClose}
          >
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <div className="admin-dialog__content">{children}</div>
        {footer ? <div className="dialog__actions">{footer}</div> : null}
      </div>
    </div>
  );
}
