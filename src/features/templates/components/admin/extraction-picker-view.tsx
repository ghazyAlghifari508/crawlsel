import { ChevronLeft, ChevronRight, Clock, Code2, FileText, Search } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AdminEmptyState } from "~/features/admin/components/admin-page";
import { Notice } from "~/features/scrape/components/shared/notice";
import { TYPE_LABELS } from "~/features/templates/components/labels";
import type {
  EligibleExtractionItem,
  EligibleExtractionPage,
  ExtractionFilterType,
} from "~/features/templates/types/creation";
import { apiListEligibleExtractions } from "./admin-creation-api";

const FILTER_TABS: ReadonlyArray<{ value: ExtractionFilterType; label: string }> = [
  { value: "all", label: "All" },
  { value: "design_md", label: "DESIGN.md" },
  { value: "html", label: "HTML" },
];

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function ExtractionPickerView({
  selectedId,
  onSelect,
  onSwitchToExtract,
  onContinue,
  onCancel,
}: {
  selectedId: string | null;
  onSelect: (item: EligibleExtractionItem | null) => void;
  onSwitchToExtract: () => void;
  onContinue: (item: EligibleExtractionItem) => void;
  onCancel: () => void;
}) {
  const [filterType, setFilterType] = useState<ExtractionFilterType>("all");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<EligibleExtractionPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const reqRef = useRef(0);

  const load = useCallback(
    async (type: ExtractionFilterType, search: string, targetPage: number) => {
      const seq = ++reqRef.current;
      setLoading(true);
      setError(null);
      try {
        const result = await apiListEligibleExtractions({
          type,
          search,
          page: targetPage,
          pageSize: 6,
        });
        if (seq === reqRef.current) setData(result);
      } catch (err) {
        if (seq === reqRef.current) {
          setError(err instanceof Error ? err.message : "Could not load extractions.");
        }
      } finally {
        if (seq === reqRef.current) setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void load(filterType, searchQuery, page);
  }, [filterType, searchQuery, page, load]);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  function handleSearchChange(value: string) {
    setSearchInput(value);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setPage(1);
      setSearchQuery(value.trim());
    }, 300);
  }

  function clearFilters() {
    clearTimeout(timerRef.current);
    setFilterType("all");
    setSearchInput("");
    setSearchQuery("");
    setPage(1);
    onSelect(null);
  }

  const selectedItem = data?.items.find((item) => item.id === selectedId && item.eligible) ?? null;
  const filtered = filterType !== "all" || searchQuery.length > 0;

  return (
    <div className="admin-tpl-ext-picker">
      <div className="admin-tpl-type-tabs" role="tablist" aria-label="Filter extractions by type">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={filterType === tab.value}
            className={
              filterType === tab.value
                ? "admin-tpl-type-tab admin-tpl-type-tab--active"
                : "admin-tpl-type-tab"
            }
            onClick={() => {
              setFilterType(tab.value);
              setPage(1);
              onSelect(null);
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="admin-search">
        <Search size={16} strokeWidth={1.75} className="admin-search__icon" aria-hidden="true" />
        <input
          type="search"
          aria-label="Search website or URL"
          className="field admin-search__input"
          placeholder="Search website or URL..."
          value={searchInput}
          onChange={(event) => handleSearchChange(event.currentTarget.value)}
        />
      </div>

      {error ? <Notice tone="error">{error}</Notice> : null}

      <fieldset
        className="admin-tpl-ext-list admin-tpl-fieldset-reset"
        aria-label="Completed extractions"
      >
        {loading ? (
          <output
            aria-busy="true"
            aria-label="Loading extractions"
            className="admin-tpl-ext-skeletons"
          >
            {["s1", "s2", "s3"].map((key) => (
              <div key={key} className="admin-tpl-ext-skeleton">
                <span className="admin-skeleton-bar" />
              </div>
            ))}
          </output>
        ) : !data || data.items.length === 0 ? (
          !data?.hasAny && !filtered ? (
            <AdminEmptyState
              variant="compact"
              media={<Clock size={22} strokeWidth={1.75} />}
              title="No eligible extractions"
              description="Use a completed HTML or DESIGN.md extraction, or extract a website directly."
              action={
                <button type="button" className="button-secondary" onClick={onSwitchToExtract}>
                  Extract from URL
                </button>
              }
            />
          ) : (
            <AdminEmptyState
              variant="compact"
              title="No matching extractions"
              description="Try a different search or filter."
              action={
                <button type="button" className="button-secondary" onClick={clearFilters}>
                  Clear filters
                </button>
              }
            />
          )
        ) : (
          data.items.map((item) => {
            const isSelected = selectedId === item.id && item.eligible;
            return (
              <label
                key={item.id}
                data-disabled={item.eligible ? undefined : "true"}
                className={
                  isSelected ? "admin-tpl-ext-row admin-tpl-ext-row--selected" : "admin-tpl-ext-row"
                }
              >
                <input
                  type="radio"
                  name="eligibleExtraction"
                  value={item.id}
                  className="visually-hidden"
                  checked={isSelected}
                  disabled={!item.eligible}
                  onChange={() => onSelect(item)}
                />
                <span
                  className={
                    isSelected
                      ? "admin-tpl-ext-radio admin-tpl-ext-radio--checked"
                      : "admin-tpl-ext-radio"
                  }
                  aria-hidden="true"
                />
                <span className="admin-tpl-thumb" aria-hidden="true">
                  {item.screenshotUrl ? (
                    <img src={item.screenshotUrl} alt="" loading="lazy" />
                  ) : item.type === "design_md" ? (
                    <FileText size={16} strokeWidth={1.75} />
                  ) : (
                    <Code2 size={16} strokeWidth={1.75} />
                  )}
                </span>
                <span className="admin-tpl-ext-row__copy">
                  <span className="admin-tpl-ext-row__title">{item.websiteName}</span>
                  <span className="admin-tpl-ext-row__url">{item.sourceUrl}</span>
                  <span className="admin-tpl-ext-row__meta">
                    {TYPE_LABELS[item.type]} · {formatDate(item.completedAt)}
                    {!item.eligible && item.ineligibleReason ? ` · ${item.ineligibleReason}` : ""}
                  </span>
                </span>
              </label>
            );
          })
        )}
      </fieldset>

      {data && data.total > 0 ? (
        <div className="admin-tpl-ext-pager">
          <span className="admin-tpl-ext-pager__count">
            {data.total.toLocaleString("en-US")} {data.total === 1 ? "extraction" : "extractions"}
          </span>
          <div className="admin-pagination__controls">
            <button
              type="button"
              className="admin-page-btn"
              aria-label="Previous page"
              disabled={loading || page <= 1}
              onClick={() => {
                setPage((p) => Math.max(1, p - 1));
                onSelect(null);
              }}
            >
              <ChevronLeft size={15} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <span className="admin-tpl-ext-pager__page">
              {page} / {Math.max(1, data.pageCount)}
            </span>
            <button
              type="button"
              className="admin-page-btn"
              aria-label="Next page"
              disabled={loading || page >= data.pageCount}
              onClick={() => {
                setPage((p) => p + 1);
                onSelect(null);
              }}
            >
              <ChevronRight size={15} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      <div className="dialog__actions admin-tpl-ext-footer">
        <button type="button" className="button-secondary" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="button-primary"
          disabled={!selectedItem}
          onClick={() => {
            if (selectedItem) onContinue(selectedItem);
          }}
        >
          Create template draft
        </button>
      </div>
    </div>
  );
}
