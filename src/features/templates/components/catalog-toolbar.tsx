import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useSearchDraft } from "~/components/ui/use-search-draft";
import { templatesCopy } from "~/config/copy-templates";
import {
  parseTemplateCatalogSearch,
  type TemplateCatalogSearch,
  toTemplateCatalogParams,
} from "~/features/templates/types/catalog-search";
import { TEMPLATE_CATEGORY_OPTIONS, TEMPLATE_TYPE_OPTIONS } from "./labels";

/**
 * One toolbar for the whole catalog: type tabs on the left, category and search
 * on the right. Every control writes validated search params, so the browser,
 * a refresh and a shared link all restore the same view. Type tabs and the
 * category are links because each is a real, shareable location; only the typed
 * query needs a debounced commit.
 */
export function TemplateCatalogToolbar({ search }: { search: TemplateCatalogSearch }) {
  const navigate = useNavigate();
  const committedQuery = search.q ?? "";

  function commitQuery(next: string) {
    const resolved = parseTemplateCatalogSearch({ ...search, q: next, page: 1 });
    // An unchanged query must not re-arm the debounce or rewrite history.
    if ((resolved.q ?? "") === committedQuery) return;
    void navigate({
      to: "/templates",
      search: toTemplateCatalogParams(resolved),
      replace: true,
    });
  }

  const [draft, setDraft] = useSearchDraft(committedQuery, commitQuery);

  return (
    <search className="templates-toolbar" aria-label={templatesCopy.toolbar.label}>
      <nav className="templates-types" aria-label={templatesCopy.types.label}>
        <ul className="templates-types__list">
          {TEMPLATE_TYPE_OPTIONS.map((option) => {
            const selected = option.value === search.type;
            const next = toTemplateCatalogParams(
              parseTemplateCatalogSearch({ ...search, type: option.value, page: 1 }),
            );
            return (
              <li key={option.value}>
                <Link
                  to="/templates"
                  search={next}
                  // Selection follows the resolved type, not the raw URL, so an
                  // explicit aria-current is the single source of truth here.
                  activeOptions={{ exact: true }}
                  aria-current={selected ? "page" : undefined}
                  className={
                    selected
                      ? "templates-types__link templates-types__link--selected"
                      : "templates-types__link"
                  }
                >
                  {option.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="templates-filters">
        <label className="templates-filters__select">
          <span className="visually-hidden">{templatesCopy.categories.label}</span>
          <select
            className="field"
            value={search.category ?? ""}
            onChange={(event) => {
              const category = event.currentTarget.value;
              const next = parseTemplateCatalogSearch({
                ...search,
                category: category === "" ? undefined : category,
                page: 1,
              });
              void navigate({ to: "/templates", search: toTemplateCatalogParams(next) });
            }}
          >
            {TEMPLATE_CATEGORY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value === "all" ? "" : option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <div className="templates-filters__search">
          <label htmlFor="templates-search" className="visually-hidden">
            {templatesCopy.search.label}
          </label>
          <MagnifyingGlassIcon size={16} aria-hidden="true" className="templates-filters__icon" />
          <input
            id="templates-search"
            type="search"
            className="field"
            value={draft}
            placeholder={templatesCopy.search.placeholder}
            autoComplete="off"
            maxLength={80}
            onChange={(event) => setDraft(event.currentTarget.value)}
          />
          {draft.length > 0 ? (
            <button
              type="button"
              className="templates-filters__clear"
              aria-label={templatesCopy.search.clear}
              onClick={() => {
                setDraft("");
                commitQuery("");
              }}
            >
              <XIcon size={14} weight="bold" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>
    </search>
  );
}
