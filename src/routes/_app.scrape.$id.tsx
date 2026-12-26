import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { PageContainer } from "~/components/ui/page-container";
import { copy } from "~/config/copy";
import { DetailView } from "~/features/scrape/components/detail/detail-view";
import { Notice } from "~/features/scrape/components/shared/notice";
import { SignInNotice } from "~/features/scrape/components/shared/sign-in-notice";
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
  loader: async ({ params }) => loadScrapeDetail({ data: params.id }),
  pendingComponent: DetailPending,
  errorComponent: ({ reset }) => <DetailError onRetry={reset} />,
  component: DetailPage,
});

function DetailPage() {
  const { id } = Route.useParams();
  const router = useRouter();
  const loaded = Route.useLoaderData();
  if (loaded.kind === "unauthenticated") {
    return (
      <PageContainer>
        <div className="route-state">
          <SignInNotice nextPath={`/scrape/${encodeURIComponent(id)}`} />
        </div>
      </PageContainer>
    );
  }
  if (loaded.kind === "not_found") {
    return (
      <PageContainer>
        <DetailNotFound />
      </PageContainer>
    );
  }
  return (
    <PageContainer>
      <DetailView
        initial={loaded.detail}
        onStatusTransition={() => router.invalidate({ filter: (m) => m.routeId === "/_app" })}
        onUnauthenticated={() => {
          router.clearCache();
          return router.invalidate();
        }}
      />
    </PageContainer>
  );
}

function DetailNotFound() {
  return (
    <section className="not-found">
      <p className="eyebrow">404</p>
      <h1 className="type-heading-lg">{copy.detail.notFoundTitle}</h1>
      <p className="type-body">{copy.detail.notFoundBody}</p>
      <div className="route-state__actions">
        <Link to="/scrape/history" className="button-secondary">
          {copy.detail.backToHistory}
        </Link>
        <Link to="/scrape" className="button-primary">
          {copy.detail.backToWorkspace}
        </Link>
      </div>
    </section>
  );
}

function DetailPending() {
  return (
    <PageContainer>
      <div className="route-state" role="status" aria-live="polite">
        <Notice>{copy.detail.loading}</Notice>
      </div>
    </PageContainer>
  );
}

function DetailError({ onRetry }: { onRetry: () => void }) {
  const router = useRouter();
  return (
    <PageContainer>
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
    </PageContainer>
  );
}
