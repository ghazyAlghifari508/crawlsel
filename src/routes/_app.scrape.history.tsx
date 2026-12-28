import { createFileRoute, redirect } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import { DEFAULT_SIGN_IN_PATH, resolveAuthGuard } from "~/features/auth/guards";
import { HistoryError } from "~/features/scrape/components/history/history-error";
import { HistoryPending } from "~/features/scrape/components/history/history-pending";
import { HistoryView } from "~/features/scrape/components/history/history-view";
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
  loader: async ({ deps, location }) => {
    const loaded = await loadScrapeHistory({ data: parseScrapeHistorySearch(deps) });
    if (loaded.kind === "unauthenticated") {
      const guard = resolveAuthGuard(null, {
        nextPath: `${location.pathname}${location.searchStr}`,
        signInPath: DEFAULT_SIGN_IN_PATH,
      });
      throw redirect({ href: guard.status === "redirect" ? guard.to : DEFAULT_SIGN_IN_PATH });
    }
    return loaded;
  },
  pendingComponent: HistoryPending,
  errorComponent: ({ reset }) => <HistoryError onRetry={reset} />,
  component: HistoryPage,
});

function HistoryPage() {
  const loaded = Route.useLoaderData();
  return (
    <HistoryView
      search={loaded.search}
      items={loaded.items}
      total={loaded.total}
      hasHistory={loaded.hasHistory}
    />
  );
}
