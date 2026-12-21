import { createFileRoute, useRouter } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import { loadWorkspaceBillingSnapshot } from "~/features/billing/services/server-fn";
import { WorkspaceView } from "~/features/scrape/components/workspace/workspace-view";
import { useWorkspaceMode } from "~/features/scrape/hooks/use-workspace-mode";
import { loadWorkspaceModes } from "~/features/scrape/services/server/workspace";
import { ADVANCED_PARAMETER_GROUPS } from "~/features/scrape/services/workspace/parameter-groups";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import { isModeAvailable } from "~/features/scrape/types/modes";
import { parseScrapeWorkspaceSearch } from "~/features/scrape/types/workspace";

export const Route = createFileRoute("/scrape/")({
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
  loader: async () => {
    const [modes, billing] = await Promise.all([
      loadWorkspaceModes(),
      loadWorkspaceBillingSnapshot(),
    ]);
    return { modes, billing };
  },
  component: WorkspacePage,
});

function WorkspacePage() {
  const { session } = Route.useRouteContext();
  const router = useRouter();
  const { mode, setMode } = useWorkspaceMode();
  const { modes, billing } = Route.useLoaderData();
  return (
    <WorkspaceView
      modes={modes}
      mode={mode}
      onModeChange={setMode}
      groups={ADVANCED_PARAMETER_GROUPS[mode]}
      available={isModeAvailable(mode, modes)}
      maxDesignViews={SCRAPE_LIMITS.designViews}
      billing={billing}
      authenticated={session !== null}
      onUnauthenticated={() => {
        router.clearCache();
        return router.invalidate();
      }}
    />
  );
}
