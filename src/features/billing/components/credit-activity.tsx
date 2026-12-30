import { Activity, ChevronDown, Coins, SlidersHorizontal } from "lucide-react";
import { Fragment, type ReactNode, useId, useState } from "react";
import {
  BILLING_PAGE_SIZE,
  type BillingPageResult,
  type CreditActivityFilter,
  type CreditActivityPageRequest,
} from "~/features/billing/pagination";
import { loadCreditActivityPage } from "~/features/billing/services/server-fn";
import type { CreditActivityItem } from "~/features/billing/types";
import { ModeIcon } from "~/features/scrape/components/shared/mode-icon";
import {
  describeCreditActivityItem,
  formatBillingDate,
  formatUtcTimestamp,
} from "./billing-display";
import { BillingPagination } from "./billing-pagination";
import { CreditActivityDetails } from "./credit-activity-details";
import { useBillingPage } from "./use-billing-page";

const FILTER_OPTIONS: ReadonlyArray<{ value: CreditActivityFilter; label: string }> = [
  { value: "all", label: "All activity" },
  { value: "extractions", label: "Extractions" },
  { value: "allocations", label: "Credit allocations" },
  { value: "adjustments", label: "Credit adjustments" },
];

const SKELETON_KEYS = ["s1", "s2", "s3", "s4", "s5"] as const;

function renderActivityIcon(item: CreditActivityItem): ReactNode {
  if (item.kind === "allocation") {
    return <Coins size={16} strokeWidth={1.75} aria-hidden="true" />;
  }
  if (item.kind === "adjustment") {
    return <SlidersHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />;
  }
  if (item.scrapeMode) {
    return <ModeIcon mode={item.scrapeMode} size={16} />;
  }
  return <Activity size={16} strokeWidth={1.75} aria-hidden="true" />;
}

function hasExpandableDetails(item: CreditActivityItem): boolean {
  if (item.correlated) return true;
  if (item.entries.length > 0) return true;
  return Boolean(item.primaryReason || item.scrapeReference);
}

export function CreditActivity({ initial }: { initial: BillingPageResult<CreditActivityItem> }) {
  const headingId = useId();
  const [prevInitial, setPrevInitial] = useState(initial);
  const [filter, setFilter] = useState<CreditActivityFilter>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  if (prevInitial !== initial) {
    setPrevInitial(initial);
    setFilter("all");
    setExpandedId(null);
  }
  const { result, pending, request, retry } = useBillingPage<
    CreditActivityItem,
    CreditActivityPageRequest
  >(initial, loadCreditActivityPage, (page) => ({
    page,
    pageSize: BILLING_PAGE_SIZE,
    filter,
  }));

  function handlePageChange(nextPage: number) {
    setExpandedId(null);
    void request({ page: nextPage, pageSize: BILLING_PAGE_SIZE, filter });
  }

  function handleFilterChange(nextFilter: CreditActivityFilter) {
    setFilter(nextFilter);
    setExpandedId(null);
    void request({ page: 1, pageSize: BILLING_PAGE_SIZE, filter: nextFilter });
  }

  const showTable = result.kind === "ready";
  const showSkeleton = pending && result.kind !== "ready";

  return (
    <section className="billing-block" aria-labelledby={headingId}>
      <div className="billing-block__head">
        <h2 id={headingId} className="billing-block__title">
          Credit activity
        </h2>
        <div className="billing-filter-select">
          <select
            className="billing-filter-select__control"
            aria-label="Filter credit activity"
            value={filter}
            disabled={pending}
            onChange={(event) => {
              const match = FILTER_OPTIONS.find((opt) => opt.value === event.target.value);
              if (match) handleFilterChange(match.value);
            }}
          >
            {FILTER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <ChevronDown
            size={14}
            strokeWidth={1.75}
            className="billing-filter-select__icon"
            aria-hidden="true"
          />
        </div>
      </div>

      <div className="billing-data-surface" aria-busy={pending}>
        <div className="billing-data-scroll">
          <table className="billing-data-table" aria-labelledby={headingId}>
            <caption className="visually-hidden">
              Credit usage, reservations, allocations, and adjustments for your account.
            </caption>
            <thead>
              <tr>
                <th scope="col">Activity</th>
                <th scope="col" className="billing-col-date">
                  Date (UTC)
                </th>
                <th scope="col" className="billing-col-credits">
                  Credits
                </th>
                <th scope="col" className="billing-col-toggle">
                  <span className="visually-hidden">Details</span>
                </th>
              </tr>
            </thead>
            {showSkeleton ? (
              <tbody aria-hidden="true">
                {SKELETON_KEYS.map((key) => (
                  <tr key={key} className="billing-data-row">
                    <td>
                      <span className="billing-skeleton-bar" />
                    </td>
                    <td>
                      <span className="billing-skeleton-bar" />
                    </td>
                    <td>
                      <span className="billing-skeleton-bar billing-skeleton-bar--short" />
                    </td>
                    <td />
                  </tr>
                ))}
              </tbody>
            ) : showTable && result.data.items.length > 0 ? (
              <tbody>
                {result.data.items.map((item) => {
                  const view = describeCreditActivityItem(item);
                  const expandable = hasExpandableDetails(item);
                  const expanded = expandable && expandedId === item.id;
                  const panelId = `${headingId}-panel-${item.id.replaceAll(":", "-")}`;
                  const toggleLabel = view.secondary
                    ? `${view.title}, ${view.secondary}`
                    : view.title;

                  return (
                    <Fragment key={item.id}>
                      <tr
                        className={
                          pending
                            ? "billing-data-row billing-table-row--pending"
                            : "billing-data-row"
                        }
                        data-expanded={expanded || undefined}
                      >
                        <td>
                          <div className="billing-activity-cell">
                            <span className="billing-activity-cell__icon">
                              {renderActivityIcon(item)}
                            </span>
                            <div className="billing-activity-cell__copy">
                              <span className="billing-cell-primary">{view.title}</span>
                              {view.secondary ? (
                                <span className="billing-cell-secondary">{view.secondary}</span>
                              ) : null}
                            </div>
                          </div>
                        </td>
                        <td className="billing-col-date">
                          <time
                            dateTime={item.occurredAt}
                            title={`${formatUtcTimestamp(item.occurredAt)} UTC`}
                          >
                            {formatBillingDate(item.occurredAt)}
                          </time>
                        </td>
                        <td className="billing-col-credits">
                          <span
                            className={
                              view.isPending
                                ? "billing-credits-value billing-credits-value--pending"
                                : "billing-credits-value"
                            }
                          >
                            {view.credits}
                          </span>
                          {view.creditsNote ? (
                            <span className="billing-cell-secondary">{view.creditsNote}</span>
                          ) : null}
                        </td>
                        <td className="billing-col-toggle">
                          {expandable ? (
                            <button
                              type="button"
                              className="billing-toggle-btn"
                              aria-expanded={expanded}
                              aria-controls={panelId}
                              aria-label={`${expanded ? "Hide" : "Show"} details for ${toggleLabel}`}
                              onClick={() => setExpandedId(expanded ? null : item.id)}
                            >
                              <ChevronDown
                                size={16}
                                strokeWidth={1.75}
                                className="billing-toggle-btn__icon"
                                aria-hidden="true"
                              />
                            </button>
                          ) : null}
                        </td>
                      </tr>
                      {expanded ? (
                        <tr id={panelId} className="billing-activity-detail-row">
                          <td colSpan={4}>
                            <CreditActivityDetails item={item} />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            ) : null}
          </table>
        </div>

        {!showSkeleton && result.kind !== "ready" ? (
          <div role="alert" className="billing-error-bar">
            <p>
              {result.kind === "unauthenticated"
                ? "Your session expired."
                : "Could not load credit activity."}
            </p>
            <button
              type="button"
              className="button-secondary button--small"
              disabled={pending}
              onClick={() => void retry()}
            >
              {pending ? "Loading…" : "Retry"}
            </button>
          </div>
        ) : null}

        {!showSkeleton && result.kind === "ready" && result.data.items.length === 0 ? (
          filter === "all" ? (
            <div className="billing-table-empty">
              <p className="billing-table-empty__title">No credit activity yet</p>
              <p className="billing-table-empty__description">
                Your credit usage and allocations will appear here.
              </p>
            </div>
          ) : (
            <div className="billing-table-empty">
              <p className="billing-table-empty__title">No matching activity</p>
              <p className="billing-table-empty__description">
                Try another category or show all credit activity.
              </p>
              <div className="billing-table-empty__action">
                <button
                  type="button"
                  className="button-secondary button--small"
                  disabled={pending}
                  onClick={() => handleFilterChange("all")}
                >
                  Clear filter
                </button>
              </div>
            </div>
          )
        ) : null}
      </div>

      {result.kind === "ready" ? (
        <BillingPagination
          page={result.data}
          pending={pending}
          onPageChange={handlePageChange}
          label="Credit activity pages"
          singularLabel="activity"
          pluralLabel="activities"
        />
      ) : null}
    </section>
  );
}
