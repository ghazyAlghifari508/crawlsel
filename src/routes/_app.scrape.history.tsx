import { createFileRoute } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import { HistoryError } from "~/features/scrape/components/history/history-error";
import { HistoryPending } from "~/features/scrape/components/history/history-pending";
import { HistoryView } from "~/features/scrape/components/history/history-view";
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
      <div className="route-state">
        <SignInNotice nextPath="/scrape/history" />
      </div>
    );
  }
  return (
    <HistoryView
      search={loaded.search}
      items={loaded.items}
      total={loaded.total}
      hasHistory={loaded.hasHistory}
    />
  );
}
