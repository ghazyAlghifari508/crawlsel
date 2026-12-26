import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { PageContainer } from "~/components/ui/page-container";
import { copy } from "~/config/copy";
import { HistoryView } from "~/features/scrape/components/history/history-view";
import { Notice } from "~/features/scrape/components/shared/notice";
import { SignInNotice } from "~/features/scrape/components/shared/sign-in-notice";
import { loadScrapeHistory } from "~/features/scrape/services/server/loaders";
import {
  parseScrapeHistorySearch,
  toScrapeHistorySearchParams,
} from "~/features/scrape/types/history";

export const Route = createFileRoute("/_app/scrape/history")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  head: () => ({
    meta: [
      { title: copy.history.metaTitle },
      { name: "description", content: copy.history.metaDescription },
    ],
  }),
  validateSearch: (search) => toScrapeHistorySearchParams(parseScrapeHistorySearch(search)),
  loaderDeps: ({ search }) => ({ ...search }),
  loader: async ({ deps }) => loadScrapeHistory({ data: parseScrapeHistorySearch(deps) }),
  pendingComponent: HistoryPending,
  errorComponent: ({ reset }) => <HistoryError onRetry={reset} />,
  component: HistoryPage,
});

function HistoryPage() {
  const loaded = Route.useLoaderData();
  if (loaded.kind === "unauthenticated") {
    return (
      <PageContainer>
        <div className="route-state">
          <SignInNotice nextPath="/scrape/history" />
        </div>
      </PageContainer>
    );
  }
  return (
    <PageContainer>
      <HistoryView search={loaded.search} items={loaded.items} total={loaded.total} />
    </PageContainer>
  );
}

function HistoryPending() {
  return (
    <PageContainer>
      <div className="route-state" role="status" aria-live="polite">
        <Notice>{copy.history.loading}</Notice>
      </div>
    </PageContainer>
  );
}

function HistoryError({ onRetry }: { onRetry: () => void }) {
  const router = useRouter();
  return (
    <PageContainer>
      <div className="route-state">
        <Notice tone="error" title={copy.history.loadErrorTitle}>
          {copy.history.loadErrorBody}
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
            {copy.history.retry}
          </button>
          <Link to="/scrape" className="button-ghost">
            {copy.auth.signIn.backToWorkspace}
          </Link>
        </div>
      </div>
    </PageContainer>
  );
}
