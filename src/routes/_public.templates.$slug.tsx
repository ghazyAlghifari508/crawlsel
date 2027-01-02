import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { templatesCopy } from "~/config/copy-templates";
import { DEFAULT_SIGN_IN_PATH, resolveAuthGuard } from "~/features/auth/guards";
import {
  TemplateDetailError,
  TemplateDetailNotFound,
  TemplateDetailPending,
} from "~/features/templates/components/detail/detail-states";
import { TemplateDetailView } from "~/features/templates/components/detail/detail-view";
import { HtmlTemplateDetail } from "~/features/templates/components/detail/html-detail";
import { loadTemplateDetail } from "~/features/templates/services/server-fn";

/**
 * Authenticated template detail under the public layout: type-specific
 * presentation and navigation with no workspace sidebar or duplicate route.
 * `beforeLoad` redirects guests with the full location preserved as `next`;
 * the loader still resolves the viewer on the server so protected content is
 * never rendered or serialized before authorization succeeds.
 */
export const Route = createFileRoute("/_public/templates/$slug")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  beforeLoad: ({ context, location }) => {
    const guard = resolveAuthGuard(context.session, {
      nextPath: `${location.pathname}${location.searchStr}${location.hash ? `#${location.hash}` : ""}`,
      signInPath: DEFAULT_SIGN_IN_PATH,
    });
    if (guard.status === "redirect") throw redirect({ href: guard.to });
  },
  loader: async ({ params, location }) => {
    const loaded = await loadTemplateDetail({ data: { slug: params.slug } });
    if (loaded.kind === "unauthenticated") {
      const guard = resolveAuthGuard(null, {
        nextPath: `${location.pathname}${location.searchStr}${location.hash ? `#${location.hash}` : ""}`,
        signInPath: DEFAULT_SIGN_IN_PATH,
      });
      throw redirect({ href: guard.status === "redirect" ? guard.to : DEFAULT_SIGN_IN_PATH });
    }
    if (loaded.kind === "missing") throw notFound();
    return { detail: loaded.detail };
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData
          ? templatesCopy.detail.metaTitle(loaderData.detail.name)
          : templatesCopy.detail.metaTitle("Template"),
      },
      {
        name: "description",
        content: loaderData
          ? templatesCopy.detail.metaDescription(loaderData.detail.name)
          : templatesCopy.meta.description,
      },
    ],
  }),
  pendingComponent: TemplateDetailPending,
  errorComponent: ({ reset }) => <TemplateDetailError onRetry={reset} />,
  notFoundComponent: TemplateDetailNotFound,
  component: TemplateDetailPage,
});

function TemplateDetailPage() {
  const { detail } = Route.useLoaderData();
  // Keyed by identity so copy mode, source windowing and scroll offsets reset
  // when navigating between related templates.
  return detail.type === "html" ? (
    <HtmlTemplateDetail key={`${detail.id}:${detail.updatedAt}`} detail={detail} />
  ) : (
    <TemplateDetailView key={detail.id} detail={detail} />
  );
}
