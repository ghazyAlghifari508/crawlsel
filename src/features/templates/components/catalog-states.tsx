import { FileTextIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { Link, useRouter } from "@tanstack/react-router";
import {
  EmptyState,
  EmptyStateActions,
  EmptyStateDescription,
  EmptyStateMedia,
  EmptyStateTitle,
} from "~/components/ui/empty-state";
import { templatesCopy } from "~/config/copy-templates";
import { Notice } from "~/features/scrape/components/shared/notice";
import {
  type TemplateCatalogSearch,
  toTemplateCatalogParams,
} from "~/features/templates/types/catalog-search";

/**
 * Two distinct empty conditions: a catalog with nothing published yet, and a
 * filter combination that matched nothing. Neither invents content or offers a
 * create action to ordinary visitors.
 */
export function TemplateCatalogEmpty({
  search,
  filtered,
}: {
  search: TemplateCatalogSearch;
  filtered: boolean;
}) {
  const copy = filtered ? templatesCopy.noResults : templatesCopy.empty;
  return (
    <EmptyState className="templates-empty">
      <EmptyStateMedia>
        <span className="empty-state__icon">
          {filtered ? <MagnifyingGlassIcon size={18} /> : <FileTextIcon size={18} />}
        </span>
      </EmptyStateMedia>
      <EmptyStateTitle>{copy.title}</EmptyStateTitle>
      <EmptyStateDescription>{copy.description}</EmptyStateDescription>
      {filtered ? (
        <EmptyStateActions>
          <Link
            to="/templates"
            search={toTemplateCatalogParams({ type: search.type, page: 1 })}
            className="button-secondary"
          >
            {templatesCopy.noResults.action}
          </Link>
        </EmptyStateActions>
      ) : null}
    </EmptyState>
  );
}

/** A failed query keeps the page honest: it is an error, not an empty catalog. */
export function TemplateCatalogError({ onRetry }: { onRetry: () => void }) {
  const router = useRouter();
  return (
    <div className="templates-error">
      <Notice tone="error" title={templatesCopy.error.title}>
        {templatesCopy.error.description}
      </Notice>
      <button
        type="button"
        className="button-secondary"
        onClick={() => {
          onRetry();
          void router.invalidate();
        }}
      >
        {templatesCopy.error.retry}
      </button>
    </div>
  );
}
