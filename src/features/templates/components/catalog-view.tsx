import { PageContainer } from "~/components/ui/page-container";
import { LandingFooter } from "~/features/landing/components/landing-footer";
import { TemplateCatalogGrid } from "~/features/templates/components/catalog-grid";
import { TemplateCatalogIntro } from "~/features/templates/components/catalog-intro";
import { TemplateCatalogPagination } from "~/features/templates/components/catalog-pagination";
import { TemplateCatalogEmpty } from "~/features/templates/components/catalog-states";
import { TemplateCatalogToolbar } from "~/features/templates/components/catalog-toolbar";
import type { CatalogPage } from "~/features/templates/types/catalog";
import type { TemplateCatalogSearch } from "~/features/templates/types/catalog-search";

/** The public catalog: one narrow introduction, one toolbar, one grid. */
export function TemplateCatalogView({
  search,
  page,
}: {
  search: TemplateCatalogSearch;
  page: CatalogPage;
}) {
  const filtered = Boolean(search.category || search.q);

  return (
    <>
      <section className="templates-page" aria-labelledby="templates-heading">
        <PageContainer width="wide">
          <TemplateCatalogIntro />
          <TemplateCatalogToolbar search={search} />
          {page.items.length > 0 ? (
            <TemplateCatalogGrid items={page.items} />
          ) : (
            <TemplateCatalogEmpty search={search} filtered={filtered} />
          )}
          <TemplateCatalogPagination search={search} pageCount={page.pageCount} />
        </PageContainer>
      </section>
      <LandingFooter />
    </>
  );
}
