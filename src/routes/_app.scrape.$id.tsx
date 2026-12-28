import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import { DEFAULT_SIGN_IN_PATH, resolveAuthGuard } from "~/features/auth/guards";
import { DetailView } from "~/features/scrape/components/detail/detail-view";
import { ExtractionNotFound } from "~/features/scrape/components/detail/extraction-not-found";
import { Notice } from "~/features/scrape/components/shared/notice";
import { loadScrapeDetail } from "~/features/scrape/services/server/loaders";

export const Route = createFileRoute("/_app/scrape/$id")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  head: () => ({
    meta: [
      { title: copy.detail.metaTitle },
      { name: "description", content: "Inspect one Crawlsel extraction and its results." },
    ],
  }),
  loader: async ({ params, location }) => {
    const loaded = await loadScrapeDetail({ data: params.id });
    if (loaded.kind === "unauthenticated") {
      const guard = resolveAuthGuard(null, {
        nextPath: `${location.pathname}${location.searchStr}`,
        signInPath: DEFAULT_SIGN_IN_PATH,
      });
      throw redirect({ href: guard.status === "redirect" ? guard.to : DEFAULT_SIGN_IN_PATH });
    }
    return loaded;
  },
  pendingComponent: DetailPending,
  errorComponent: ({ reset }) => <DetailError onRetry={reset} />,
  component: DetailPage,
});

function DetailPage() {
  const router = useRouter();
  const loaded = Route.useLoaderData();
  if (loaded.kind === "not_found") {
    return <ExtractionNotFound />;
  }
  return (
    <DetailView
      initial={loaded.detail}
      onStatusTransition={() => router.invalidate({ filter: (m) => m.routeId === "/_app" })}
      onUnauthenticated={() => {
        router.clearCache();
        return router.invalidate();
      }}
    />
  );
}

function DetailPending() {
  return (
    <div className="route-state" role="status" aria-live="polite">
      <Notice>{copy.detail.loading}</Notice>
    </div>
  );
}

function DetailError({ onRetry }: { onRetry: () => void }) {
  const router = useRouter();
  return (
    <div className="route-state">
      <Notice tone="error" title={copy.detail.loadErrorTitle}>
        {copy.detail.loadErrorBody}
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
          {copy.detail.retryLoad}
        </button>
        <Link to="/scrape/history" className="button-ghost">
          {copy.detail.backToHistory}
        </Link>
      </div>
    </div>
  );
}
