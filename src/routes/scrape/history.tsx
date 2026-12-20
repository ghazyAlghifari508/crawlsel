import { createFileRoute } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import { HistoryView } from "~/features/scrape/components/history/history-view";
import { SignInNotice } from "~/features/scrape/components/shared/sign-in-notice";
import { loadScrapeHistory } from "~/features/scrape/services/server/loaders";
import {
  parseScrapeHistorySearch,
  toScrapeHistorySearchParams,
} from "~/features/scrape/types/history";

export const Route = createFileRoute("/scrape/history")({
  head: () => ({
    meta: [
      { title: copy.history.metaTitle },
      { name: "description", content: copy.history.metaDescription },
    ],
  }),
  validateSearch: (search) => toScrapeHistorySearchParams(parseScrapeHistorySearch(search)),
  loaderDeps: ({ search }) => ({ ...search }),
  loader: async ({ deps }) => loadScrapeHistory({ data: parseScrapeHistorySearch(deps) }),
  component: HistoryPage,
});

function HistoryPage() {
  const loaded = Route.useLoaderData();
  if (loaded.kind === "unauthenticated") return <SignInNotice />;
  return <HistoryView search={loaded.search} items={loaded.items} total={loaded.total} />;
}
