import { createFileRoute, useRouter } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import { WorkspaceView } from "~/features/scrape/components/workspace/workspace-view";
import { useWorkspaceMode } from "~/features/scrape/hooks/use-workspace-mode";
import { loadWorkspaceModes } from "~/features/scrape/services/server/workspace";
import { ADVANCED_PARAMETER_GROUPS } from "~/features/scrape/services/workspace/parameter-groups";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import { isModeAvailable } from "~/features/scrape/types/modes";
import { parseScrapeWorkspaceSearch } from "~/features/scrape/types/workspace";

export const Route = createFileRoute("/scrape/")({
  validateSearch: (search: Record<string, unknown>) => parseScrapeWorkspaceSearch(search),
  head: () => ({
    meta: [
      { title: copy.workspace.metaTitle },
      { name: "description", content: copy.workspace.metaDescription },
    ],
  }),
  loader: async () => loadWorkspaceModes(),
  component: WorkspacePage,
});

function WorkspacePage() {
  const { session } = Route.useRouteContext();
  const router = useRouter();
  const { mode, setMode } = useWorkspaceMode();
  const modes = Route.useLoaderData();
  return (
    <WorkspaceView
      modes={modes}
      mode={mode}
      onModeChange={setMode}
      groups={ADVANCED_PARAMETER_GROUPS[mode]}
      available={isModeAvailable(mode, modes)}
      maxDesignViews={SCRAPE_LIMITS.designViews}
      authenticated={session !== null}
      onUnauthenticated={() => {
        router.clearCache();
        return router.invalidate();
      }}
    />
  );
}
