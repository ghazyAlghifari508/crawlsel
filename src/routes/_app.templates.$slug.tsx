import { createFileRoute, notFound, redirect, useRouter } from "@tanstack/react-router";
import { BrandLoading } from "~/components/brand/brand-loading";
import { templatesCopy } from "~/config/copy-templates";
import { DEFAULT_SIGN_IN_PATH, resolveAuthGuard } from "~/features/auth/guards";
import { Notice } from "~/features/scrape/components/shared/notice";
import { TemplateEntryView } from "~/features/templates/components/entry-view";
import { loadTemplateEntry } from "~/features/templates/services/server-fn";

/**
 * Protected template destination (TPL-04/TPL-05 own the full detail). Guests
 * are redirected by the `_app` guard with this URL preserved as `next`, and the
 * loader still resolves the viewer on the server, so no content is exposed by
 * the route guard alone.
 */
export const Route = createFileRoute("/_app/templates/$slug")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  loader: async ({ params, location }) => {
    const loaded = await loadTemplateEntry({ data: { slug: params.slug } });
    if (loaded.kind === "unauthenticated") {
      const guard = resolveAuthGuard(null, {
        nextPath: `${location.pathname}${location.searchStr}`,
        signInPath: DEFAULT_SIGN_IN_PATH,
      });
      throw redirect({ href: guard.status === "redirect" ? guard.to : DEFAULT_SIGN_IN_PATH });
    }
    if (loaded.kind === "missing") throw notFound();
    return { entry: loaded.entry };
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData ? templatesCopy.detail.metaTitle(loaderData.entry.name) : undefined,
      },
      {
        name: "description",
        content: loaderData
          ? templatesCopy.detail.metaDescription(loaderData.entry.name)
          : templatesCopy.meta.description,
      },
    ],
  }),
  pendingComponent: () => <BrandLoading label={templatesCopy.loading} />,
  errorComponent: ({ reset }) => <TemplateEntryError onRetry={reset} />,
  component: TemplateDetailPage,
});

function TemplateDetailPage() {
  const { entry } = Route.useLoaderData();
  return <TemplateEntryView entry={entry} />;
}

function TemplateEntryError({ onRetry }: { onRetry: () => void }) {
  const router = useRouter();
  return (
    <div className="workspace-page route-state">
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
  );
}
