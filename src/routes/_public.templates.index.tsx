import { createFileRoute, redirect } from "@tanstack/react-router";
import { templatesCopy } from "~/config/copy-templates";
import { TemplateCatalogPending } from "~/features/templates/components/catalog-pending";
import { TemplateCatalogError } from "~/features/templates/components/catalog-states";
import { TemplateCatalogView } from "~/features/templates/components/catalog-view";
import { loadTemplateCatalog } from "~/features/templates/services/server-fn";
import {
  needsTemplateCatalogCanonicalization,
  parseTemplateCatalogSearch,
  type TemplateCatalogSearchParams,
  toTemplateCatalogParams,
  toTemplateCatalogQuery,
} from "~/features/templates/types/catalog-search";

/**
 * Public catalog of published templates. The whole view is URL state, so a
 * refresh, a shared link and browser back/forward all restore the same filters.
 */
export const Route = createFileRoute("/_public/templates/")({
  // Publication changes must show on the next visit, and hovering a link must
  // not run a catalog query; the same policy as the public pricing route.
  preload: false,
  gcTime: 0,
  staleTime: 0,
  validateSearch: (search: Record<string, unknown>): TemplateCatalogSearchParams =>
    toTemplateCatalogParams(parseTemplateCatalogSearch(search)),
  /* The router merges the raw search over the validated one, so a stale or
   * padded value would linger in the address bar. Rewrite it once instead. */
  beforeLoad: ({ location }) => {
    if (!needsTemplateCatalogCanonicalization(location.search)) return;
    throw redirect({
      to: "/templates",
      search: toTemplateCatalogParams(parseTemplateCatalogSearch(location.search)),
      replace: true,
    });
  },
  loaderDeps: ({ search }) => toTemplateCatalogQuery(parseTemplateCatalogSearch(search)),
  loader: async ({ deps }) => {
    const page = await loadTemplateCatalog({ data: deps });
    // A link to a page that no longer exists lands on the last real page; an
    // empty catalog has only page 1, so any higher page rewrites there too.
    const lastPage = Math.max(1, page.pageCount);
    if (deps.page > lastPage && page.items.length === 0) {
      throw redirect({
        to: "/templates",
        search: toTemplateCatalogParams({
          ...parseTemplateCatalogSearch(deps),
          page: lastPage,
        }),
        replace: true,
      });
    }
    return page;
  },
  head: () => ({
    meta: [
      { title: templatesCopy.meta.title },
      { name: "description", content: templatesCopy.meta.description },
    ],
  }),
  pendingComponent: TemplateCatalogPending,
  errorComponent: ({ reset }) => <TemplateCatalogError onRetry={reset} />,
  component: TemplatesPage,
});

function TemplatesPage() {
  const search = parseTemplateCatalogSearch(Route.useSearch());
  const page = Route.useLoaderData();
  return <TemplateCatalogView search={search} page={page} />;
}
