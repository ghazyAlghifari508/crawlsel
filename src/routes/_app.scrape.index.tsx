import { createFileRoute, getRouteApi, useRouter } from "@tanstack/react-router";
import { BrandLoading } from "~/components/brand/brand-loading";
import { useAppShellResetVersion } from "~/components/shell/app-shell-context";
import { copy } from "~/config/copy";
import { WorkspaceView } from "~/features/scrape/components/workspace/workspace-view";
import { useWorkspaceMode } from "~/features/scrape/hooks/use-workspace-mode";
import { loadWorkspaceModes } from "~/features/scrape/services/server/workspace";
import { ADVANCED_PARAMETER_GROUPS } from "~/features/scrape/services/workspace/parameter-groups";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import { isModeAvailable } from "~/features/scrape/types/modes";
import type { AnySettings } from "~/features/scrape/types/parameter-spec";
import type { ScrapeMode } from "~/features/scrape/types/status";
import {
  parseScrapeWorkspaceSearch,
  type ScrapeWorkspaceSearch,
} from "~/features/scrape/types/workspace";

const appRoute = getRouteApi("/_app");

export const Route = createFileRoute("/_app/scrape/")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  validateSearch: (search: Record<string, unknown>) => parseScrapeWorkspaceSearch(search),
  head: () => ({
    meta: [
      { title: copy.workspace.metaTitle },
      { name: "description", content: copy.workspace.metaDescription },
    ],
  }),
  loader: async () => ({ modes: await loadWorkspaceModes() }),
  pendingComponent: WorkspacePending,
  component: WorkspacePage,
});

function WorkspacePending() {
  return <BrandLoading label={copy.shell.loading} />;
}

/** Only settings the selected mode actually accepts are carried from search. */
function initialSettingsFor(
  mode: ScrapeMode,
  search: ScrapeWorkspaceSearch,
): Partial<AnySettings> | undefined {
  if (mode === "design") {
    return {
      ...(search.viewport ? { viewport: search.viewport } : {}),
      ...(search.theme ? { theme: search.theme } : {}),
    };
  }
  if (mode === "crawl" && search.maxPages) {
    return { maxPages: search.maxPages };
  }
  return undefined;
}

function WorkspacePage() {
  const router = useRouter();
  const search = Route.useSearch();
  const { mode, setMode } = useWorkspaceMode();
  const { modes } = Route.useLoaderData();
  const { billing } = appRoute.useLoaderData();
  const resetVersion = useAppShellResetVersion();
  return (
    <WorkspaceView
      mode={mode}
      onModeChange={setMode}
      groups={ADVANCED_PARAMETER_GROUPS[mode]}
      available={isModeAvailable(mode, modes)}
      maxDesignViews={SCRAPE_LIMITS.designViews}
      billing={billing}
      onUnauthenticated={() => {
        router.clearCache();
        return router.invalidate();
      }}
      initialUrl={search.url}
      initialSettings={initialSettingsFor(mode, search)}
      resetVersion={resetVersion}
    />
  );
}
