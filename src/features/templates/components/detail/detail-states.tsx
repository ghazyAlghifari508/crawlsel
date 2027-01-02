import { Link, useRouter } from "@tanstack/react-router";
import { PageContainer } from "~/components/ui/page-container";
import { templatesCopy } from "~/config/copy-templates";
import { Notice } from "~/features/scrape/components/shared/notice";

const SKELETON_SOURCE_LINES = [92, 64, 78, 42, 88, 56, 70, 34, 80, 48];

/** Route pending state: two panels reserve their final geometry, one status. */
export function TemplateDetailPending() {
  const labels = templatesCopy.detail;
  return (
    <div className="tpl-detail tpl-detail--pending" aria-busy="true">
      <p className="visually-hidden" role="status">
        {labels.loading}
      </p>
      <div className="tpl-detail__chrome">
        <div className="tpl-detail__breadcrumb tpl-detail__breadcrumb--skeleton" aria-hidden="true">
          <span className="templates-skeleton templates-skeleton__line" />
        </div>
      </div>
      <div className="tpl-detail__split" aria-hidden="true">
        <div className="tpl-detail__panel tpl-detail__panel--docs">
          <div className="tpl-detail__docs-inner tpl-pending-docs">
            <span className="tpl-pending-shot templates-skeleton" />
            <span className="templates-skeleton templates-skeleton__line" />
            <span className="templates-skeleton templates-skeleton__line" />
            <div className="tpl-pending-swatches">
              <span className="tpl-pending-swatch templates-skeleton" />
              <span className="tpl-pending-swatch templates-skeleton" />
              <span className="tpl-pending-swatch templates-skeleton" />
            </div>
          </div>
        </div>
        <div className="tpl-detail__panel tpl-detail__panel--source">
          <div className="tpl-source-toolbar tpl-source-toolbar--skeleton">
            <span className="templates-skeleton templates-skeleton__line" />
          </div>
          <div className="tpl-source__body tpl-pending-source">
            {SKELETON_SOURCE_LINES.map((width) => (
              <span
                key={width}
                className="templates-skeleton tpl-pending-source__line"
                style={{ width: `${width}%` }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Route-level failure state consistent with the catalog error conventions. */
export function TemplateDetailError({ onRetry }: { onRetry: () => void }) {
  const router = useRouter();
  return (
    <PageContainer width="wide">
      <div className="tpl-detail-error route-state">
        <Notice tone="error" title={templatesCopy.error.title}>
          {templatesCopy.error.description}
        </Notice>
        <div className="route-state__actions">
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
      </div>
    </PageContainer>
  );
}

/** Route-level not-found view inside the public layout. */
export function TemplateDetailNotFound() {
  return (
    <PageContainer width="wide">
      <div className="tpl-detail-error route-state">
        <Notice title={templatesCopy.detail.notFoundTitle}>
          {templatesCopy.detail.notFoundBody}
        </Notice>
        <div className="route-state__actions">
          <Link to="/templates" className="button-secondary">
            {templatesCopy.detail.back}
          </Link>
        </div>
      </div>
    </PageContainer>
  );
}
