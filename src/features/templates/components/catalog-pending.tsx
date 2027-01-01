import { PageContainer } from "~/components/ui/page-container";
import { templatesCopy } from "~/config/copy-templates";
import { TemplateCatalogIntro } from "./catalog-intro";

const SKELETON_KEYS = ["s1", "s2", "s3", "s4", "s5", "s6"] as const;

/**
 * Catalog loading state: the final grid's geometry with the shared shimmer, so
 * the page does not jump when the real thumbnails arrive. One indicator only.
 */
export function TemplateCatalogSkeleton({ count = SKELETON_KEYS.length }: { count?: number }) {
  return (
    <>
      <p className="visually-hidden" role="status">
        {templatesCopy.loading}
      </p>
      <ul className="templates-grid" aria-hidden="true">
        {SKELETON_KEYS.slice(0, count).map((key) => (
          <li key={key} className="templates-item">
            <span className="templates-item__frame templates-skeleton" />
            <span className="templates-item__caption">
              <span className="templates-skeleton templates-skeleton__line" />
              <span className="templates-skeleton templates-skeleton__line templates-skeleton__line--short" />
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Route pending state: heading, toolbar and grid reserve their final space. */
export function TemplateCatalogPending() {
  return (
    <section className="templates-page" aria-busy="true">
      <PageContainer width="wide">
        <TemplateCatalogIntro />
        <div className="templates-toolbar templates-toolbar--skeleton" aria-hidden="true">
          <div className="templates-types">
            <span className="templates-types__list">
              <span className="templates-skeleton templates-skeleton__tab" />
              <span className="templates-skeleton templates-skeleton__tab" />
            </span>
          </div>
          <div className="templates-filters">
            <span className="templates-skeleton templates-skeleton__select" />
            <span className="templates-skeleton templates-skeleton__search" />
          </div>
        </div>
        <TemplateCatalogSkeleton />
      </PageContainer>
    </section>
  );
}
